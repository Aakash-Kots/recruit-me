# 07 — Worktrees

## Goal

Turn the single `Main` branch of `06` into a real multi-worktree workspace. The candidate creates named worktrees from the left rail; each is a literal `git worktree` on its own `workbench/<slug>` branch, carries its own agent sessions, editor tabs, terminal, and diff, and pushes back to the same repository. Creating one inserts a row (Postgres is the authority) and asks the daemon to materialize it; deleting one refuses to lose dirty or unpushed work, closes that worktree's sessions and PTY, and never touches the remote branch. When a sandbox is recreated, the daemon rebuilds every active worktree from its pushed branch where possible.

This PR adds no schema and no read path. It wires `04`'s `worktree_created` / `worktree_deleted` / `worktree_switched` emitters, extends `03`'s `control` channel with worktree commands, and fills the `worktrees` / `activeWorktreeId` / `tabsByWorktreeId` slices that `06` already keyed the stores by. After it, `08` (editor, diff) and `09` (metrics) read per-worktree state that is finally plural.

## Depends on

`06-agent-sessions.md` (the `workbench-store` shape — `worktrees`, `activeWorktreeId`, `tabsByWorktreeId`, `activeTabIdByWorktreeId`; `reduce-workbench-tabs.ts` and its "worktree removed" case; `createAgentSession` / `closeAgentSession` and `findAgentSessionForCandidate`; the session supervisor whose handles this PR disposes on delete). Through it, `04` (the event taxonomy), `useTelemetry()` (which `06` adds on `04b`'s emitter), `03` (the daemon, the WebSocket envelope, the `control` channel, `/bootstrap`, the ring buffer, `assessment_worktree` + `worktree_status`, the default `workbench/main` worktree at `/home/user/repo`, and the one-PTY-per-worktree model), and `02` (`openWorkbench`, the resizable shell, the recreate branch). Existing: `findAssessmentForCandidate` (`src/server/services/assessments/helpers.ts`), `createInstallationToken` (`src/server/github/app-auth.ts`, used by `03`'s credential helper), `assessment_repository.htmlUrl` / `defaultBranch` (`06`-business-platform), `createAuthenticatedAction` (`src/server/action-helpers.ts`), and the reducer discipline in `src/lib/helpers/search/reduce-search-terminal.ts`.

---

## Shape of the flow

```text
 browser (rail)                         daemon (Bun, in sandbox)                 Next / Postgres
 ─────────────                          ────────────────────────                 ───────────────
 "New worktree" ─► optimistic row (pending:<n>)
   createWorktree(action) ───────────────────────────────────────────────────►  dedupe slug, cap,
   ◄────────────────────────────── WorktreeView { id, slug, branchName, baseRef } insert row (active)
   rekey pending → id
   control worktree.materialize {id, slug, branch, baseRef} ─►  git fetch;
                                                                 git worktree add -b workbench/<slug>
   ◄──────────────── control worktree.materialized {id, headSha}   … lazy PTY on first attach
   confirmWorktreeMaterialized(action) ─────────────────────────────────────►  stamp createdFromSha
                                                                 emit worktree_created (daemon)

 "Delete" ─► control worktree.remove {id, force:false} ─►  git status --porcelain, @{u}..HEAD
   ◄──────────────── control worktree.remove_blocked {dirtyFileCount, unpushedCommitCount}
   AlertDialog(counts) → confirm
   control worktree.remove {id, force:true} ─►  dispose handles + PTY; git worktree remove --force
   ◄──────────────── control worktree.removed {id}                emit worktree_deleted (daemon)
   deleteWorktree(action) ──────────────────────────────────►  tx: row → deleted; its sessions → closed
   dispatch WorktreeRemoved (drop rail item, reassign active, clear tabs)

 sandbox recreated (02) ─► GET /bootstrap → worktrees[] ─►  for each: fetch;
                                                            origin/workbench/<slug>? track it
                                                            else from createdFromSha  (unpushed lost)
```

Two invariants carry over from `06`. **Postgres owns the record; the daemon only materializes it** — the browser never invents a slug, a branch, a path, or a base sha. And **the daemon is the authority on the working tree** — only it can see dirty files or unpushed commits, so the delete guard lives there, not in the action.

---

## Slug, branch, and identity

`slugify-worktree-name.ts` (pure, tested, `src/lib/helpers/workbench/`) maps a display name to a lowercase, hyphenated ASCII base slug, capped at `WORKBENCH_WORKTREE_SLUG_MAX_CHARS`. `create-worktree.ts` then makes it unique **against every row of the assessment, active or deleted**, appending `-2`, `-3`, … The reserved slug `main` (the default worktree, `03`) is treated as taken, so a worktree the candidate names "Main" becomes `main-2`.

Deleted rows count in the dedupe on purpose: their remote branch is never deleted (it is assessment evidence), so reusing the slug would collide with `origin/workbench/<slug>` on the next push. Slug uniqueness is therefore branch uniqueness, and `assessment_worktree`'s unique `(assessmentId, slug)` enforces it in the database as well.

- **Branch** `workbench/<slug>`, immutable for the worktree's life. `06` resumes an agent session by `cwd`, and the path derives from the slug, so an immutable slug is what makes resume safe.
- **Path** `/home/user/worktrees/<slug>` (the default worktree keeps `/home/user/repo`, `03`).
- **`createdFromSha`** the concrete commit the branch started at, needed to rebuild an unpushed worktree after recreation. It is resolved *in the sandbox*, so it is stamped after materialize (below), not at insert.

### Base: from `Main` or from another worktree

The create dialog offers a base. Default is **`Main`**, which materializes from a freshly fetched `origin/<defaultBranch>` so a new branch starts at the latest upstream rather than a stale local tip. The alternative is **any existing active worktree**, materialized from its branch `workbench/<otherSlug>` — its last commit, not its uncommitted edits, which stay in that worktree. The action encodes the choice as a `baseRef` string (`origin/<defaultBranch>` or `workbench/<otherSlug>`) returned to the browser for the one materialize command; it is transient and never stored, because after the first materialize the branch stands on its own and rebuild keys on the branch or `createdFromSha`.

---

## Create

`create-worktree.ts` — `createWorktree({ userId, assessmentId, name, base }) → WorktreeCreateResult`:

1. Ownership through `findAssessmentForCandidate`, plus `status === in_progress` and `environment === workbench` (the `04`/`06` posture: any other case is `AssessmentNotFoundError` → 404).
2. Cap: `count(active worktrees) ≥ WORKBENCH_MAX_WORKTREES` (8) → `WorktreeLimitError` (`WORKTREE_LIMIT_REACHED`).
3. Resolve `base`: `Main` → `baseRef = origin/<defaultBranch>`; a worktree id → verify it belongs to this assessment and is active, else `WorktreeNotFoundError`, and `baseRef = workbench/<its slug>`.
4. Slug from the name, deduped as above.
5. Insert the row `active`, `isDefault: false`, `createdFromSha: null`.
6. Return `{ worktree: WorktreeView, baseRef }`.

The action is optimistic in the manner of `06`'s `createAgentSession`. The rail dispatches `WorktreeCreateRequested` with a temp id `pending:<n>` (a store counter, not a random value — the `reduce-search-terminal.ts` rule), and the pending item shows a spinner. On `ok` it rekeys the item to the real id, sets its lifecycle to `Materializing`, and the socket sends `control` `worktree.materialize`. On error the pending item is removed and the message shown with `sonner`.

### Materialize (idempotent) and its failure path

The daemon's `worktree-manager.ts` handles `worktree.materialize { worktreeId, slug, branchName, baseRef }`:

- `git fetch origin` (best-effort; a fetch failure still allows a local base).
- If `/home/user/worktrees/<slug>` already exists **on `branchName`**, no-op — this is what makes the command safe to retry and safe to replay on reconnect.
- If the directory exists on the wrong branch or is partial, remove it and recreate.
- Otherwise `git worktree add -b <branchName> <path> <baseRef>`.
- Resolve `headSha = git rev-parse HEAD`, reply `control` `worktree.materialized { worktreeId, headSha }`, and emit `worktree_created { slug, branchName, createdFromSha: headSha }`.
- The PTY is **not** started here; `03` spawns it lazily on the first `terminal:<ptyId>` attach for the worktree. A materialized worktree the candidate never opens costs nothing.

On success the browser calls `confirmWorktreeMaterialized({ worktreeId, headSha })`, which stamps `createdFromSha` **only when it is null** (a guarded null → value write, so a replay is inert). If the browser drops before confirming, `createdFromSha` stays null and rebuild falls back to `origin/<defaultBranch>` — the base the candidate almost always chose anyway.

**Failure → keep the row, offer retry.** A `git` failure replies `control` `worktree.materialize_failed { worktreeId, reason }`; the rail sets the item's lifecycle to `Failed` and shows **Retry**, which re-sends the same idempotent `worktree.materialize`. The row is *not* marked deleted: deleting it would discard the candidate's named intent, and retry is cheap. A worktree stuck `Failed` blocks nothing else — sessions and tabs in it simply cannot be created until it is `Ready` (attach is rejected `WORKTREE_NOT_MATERIALIZED`, the code `06` already reserved).

---

## Delete

`delete-worktree.ts` — `deleteWorktree({ userId, assessmentId, worktreeId })`:

1. Ownership + status/environment as above; `findWorktreeForCandidate` resolves the worktree through its assessment.
2. `isDefault` → `WorktreeDefaultProtectedError` (`WORKTREE_DEFAULT_PROTECTED`). The default worktree is the primary checkout at `/home/user/repo`; removing it would strand the clone.
3. In one `database.transaction`: set the worktree `deleted` with `deletedAt`, and set every non-closed `assessment_agent_session` of that worktree to `closed` with `closedAt` (the same terminal transition as `06`'s `closeAgentSession`, applied in bulk). Closing the sessions here is the coordination `06` named: the worktree and its conversations die together.

The remote branch is **never** deleted. It is the candidate's pushed work and the assessment's evidence, and any PR opened from it stays valid.

### The guard, and its ordering

The daemon owns the "is this safe" check, so the browser talks to it first and reaches the action last:

```text
delete clicked
  ─► control worktree.remove { worktreeId, force: false }
        daemon: dirty  = `git status --porcelain` non-empty
                unpushed = branch has no upstream, or `git rev-list @{u}..HEAD` non-empty
        dirty || unpushed  ─► control worktree.remove_blocked { dirtyFileCount, unpushedCommitCount }
        else               ─► proceed to removal
  ◄─ remove_blocked ─► AlertDialog: "3 uncommitted files, 2 unpushed commits. Delete anyway?"
        confirm ─► control worktree.remove { worktreeId, force: true }
  daemon (force or clean): dispose the worktree's agent handles + PTY; git worktree remove --force
  ◄─ control worktree.removed { worktreeId } ─► emit worktree_deleted { slug, branchName }
  browser ─► deleteWorktree(action) ─► dispatch WorktreeRemoved
```

Doing the daemon check before the row change is what lets the candidate cancel: nothing in Postgres has moved while the dialog is open. The per-worktree counts come from this `remove_blocked` frame; the same numbers feed the rail's live "unpushed" and "dirty" badges through the periodic status frame below, so `08`'s broader unpushed-work warnings can reuse both. If the daemon is disconnected, the dialog says the working tree could not be checked and offers to delete the record anyway (the branch is untouched regardless).

Once `deleteWorktree` returns, `WorktreeRemoved` runs `reduce-workbench-worktrees.ts` (drop the rail item, reassign `activeWorktreeId` to a neighbor, defaulting to `Main`) and `reduce-workbench-tabs.ts`'s "worktree removed" case (`06`) to clear `tabsByWorktreeId[worktreeId]` and `activeTabIdByWorktreeId[worktreeId]`. Background streams in *other* worktrees are untouched.

---

## Rename

Display name only. `rename-worktree.ts` updates `name`; the slug, branch, and path are immutable (resume safety, branch/evidence stability). The rail edits inline (double-click or a menu item) and the change is optimistic. No daemon call, no telemetry — a label is not behavior.

---

## Rebuild on sandbox recreation

When `02`'s `openWorkbench` recreates a gone sandbox, `03`'s `GET /bootstrap` returns every **active** worktree as `WorktreeBootstrap[]` (`{ id, name, slug, branchName, isDefault, createdFromSha }`). The daemon rebuilds them after cloning `/home/user/repo`, default first:

```text
for each active worktree (non-default):
  git fetch origin
  if origin/<branchName> exists  ─► git worktree add <path> --track origin/<branchName>   (pushed work restored)
  else                           ─► git worktree add -b <branchName> <path> <createdFromSha ?? origin/default>
                                     (unpushed work was lost with the disk)
```

A worktree rebuilt from `createdFromSha` (or the fallback) lost its uncommitted and unpushed commits — the README's recreation exception. This is surfaced the way `06` surfaces it for sessions: `06`'s `interruptOrphanedAgentSessions` already appends a `sandbox_recreated` system note to each session on recreate, and those sessions live in these worktrees, so the candidate sees the loss where they work. `08` extends the same signal into a per-worktree "unpushed work may have been lost" banner. Because `origin/workbench/<slug>` is the durable copy, a candidate who pushes loses nothing; warn-only matches Constraint 5.

Materialize is reused, not re-implemented: rebuild is `worktree.materialize` with the branch already existing on the remote, which the idempotent path handles (`--track` instead of `-b`).

---

## The worktree `control` commands

`03` owns the `control` channel and the envelope (`{ v, channel, seq, kind, payload }` out; `{ v, channel, requestId, kind, payload }` in). `07` adds these kinds to `workbenchClientFrameSchema` / `workbenchServerFrameSchema`, discriminated on `channel === control` + `kind`:

| Dir | Kind | Payload | Driver-gated |
|---|---|---|---|
| client → daemon | `worktree.materialize` | `{ worktreeId, slug, branchName, baseRef }` | yes |
| client → daemon | `worktree.remove` | `{ worktreeId, force }` | yes |
| client → daemon | `worktree.status` | `{}` (request an immediate refresh) | no |
| daemon → client | `worktree.materialized` | `{ worktreeId, headSha }` | — |
| daemon → client | `worktree.materialize_failed` | `{ worktreeId, reason }` | — |
| daemon → client | `worktree.removed` | `{ worktreeId }` | — |
| daemon → client | `worktree.remove_blocked` | `{ worktreeId, dirtyFileCount, unpushedCommitCount }` | — |
| daemon → client | `worktree.status` | `{ statuses: WorktreeGitStatus[] }` | — |

Mutating commands are driver-only, reusing `06`'s page-level driver fence (only the driving tab may materialize, remove, or drive an agent). A demoted tab shows the rail read-only.

`WorktreeGitStatus` (schema `worktreeGitStatusSchema` in `src/lib/schemas.ts`, type in `src/lib/types/workbench.ts`) is the rail's live indicator:

```ts
/** One worktree's git state, reported by the daemon on the control channel. */
export type WorktreeGitStatus = {
  worktreeId: string;
  ahead: number;                 // commits ahead of upstream
  behind: number;                // commits behind upstream
  isDirty: boolean;              // uncommitted changes present
  dirtyFileCount: number;
  unpushedCommitCount: number;   // ahead of origin/<branch>, or all commits if never pushed
  upstreamBranch: string | null; // null until first push
};
```

The daemon recomputes statuses for all worktrees every `WORKBENCH_WORKTREE_STATUS_INTERVAL_MS` and on demand (`worktree.status`), and pushes a single `worktree.status` frame. It is defined here because the rail needs it before `08` lands; `08`'s diff panel reuses the same frame rather than defining its own. `git-worktree-status.ts` in the daemon runs `git for-each-ref` / `git status --porcelain=v2 --branch` once per worktree — cheap, and off the interactive path.

---

## Frontend state

`06` already declared the slices; `07` fills them and adds one reducer, one temp-id counter, and one type.

```ts
/** A worktree as the rail renders it; DB status plus transient materialization state. */
export type WorktreeView = {
  id: string;                     // real id, or "pending:<n>" before createWorktree returns
  name: string;
  slug: string;
  branchName: string;
  isDefault: boolean;
  status: WorktreeStatus;         // active | deleted (deleted rows never enter the rail)
  lifecycle: WorktreeLifecycle;   // pending | materializing | ready | failed  (TS-only)
  createdFromSha: string | null;
  git: WorktreeGitStatus | null;  // null until the first status frame
};
```

`WorktreeLifecycle` is a TS-only enum in `src/lib/enums/workbench.ts` (the DB `worktree_status` stays `active`/`deleted`; materialization is transient client state, not a column). `workbench-store` gains `nextPendingWorktreeIndex` beside `06`'s `nextPendingTabIndex`.

`reduce-workbench-worktrees.ts` (pure, tested), dispatched through `WorkbenchWorktreesDispatchKind`:

| Action | Effect |
|---|---|
| `WorktreesHydrated` | replace the list from the server (page load / `/bootstrap`) |
| `WorktreeCreateRequested` | append a `pending:<n>` item, lifecycle `Pending` |
| `WorktreeCreateSucceeded` | rekey `pending:<n>` → real id, lifecycle `Materializing`, same position |
| `WorktreeCreateFailed` | drop the pending item |
| `WorktreeMaterialized` | lifecycle `Ready`, `createdFromSha` from `headSha` |
| `WorktreeMaterializeFailed` | lifecycle `Failed` |
| `WorktreeGitStatusUpdated` | merge each `WorktreeGitStatus` onto its item by id |
| `WorktreeRenamed` | set `name` |
| `WorktreeSwitched` | set `activeWorktreeId` (rejects an unknown or non-`Ready` id) |
| `WorktreeRemoved` | drop the item, reassign `activeWorktreeId` to a neighbor (else `Main`) |

`WorktreeRemoved` returns both the new worktree state and the id to hand to `reduce-workbench-tabs.ts`; the store's `dispatch` applies both reducers so tabs and worktrees never disagree about which worktrees exist. The socket hook (`use-workbench-socket.ts`, `03`) routes `worktree.*` control frames to these actions, exactly as `06` routed `agent:*`.

**Switching costs nothing but a selector change.** The three panes read `tabsByWorktreeId[activeWorktreeId]`, the active worktree's terminal, and its diff. Agent streams live in the global `agent-sessions-store` (`06`), so a worktree going off screen keeps appending — the whole reason `06` chose Zustand. Switching is one `WorktreeSwitched` dispatch plus a `worktree_switched` telemetry call.

---

## UI

The left rail, in `src/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/components/`, inside `02`'s collapsible left pane:

```text
components/
├── worktree-rail.tsx            header ("Worktrees" + Plus), list, footer count "3 / 8"
├── worktree-list-item.tsx       name, branch, indicators, running spinner, context menu
└── worktree-create-dialog.tsx   name input + base picker (Main | another worktree); optimistic
```

**`worktree-rail.tsx`** renders `worktrees` from `workbench-store`, `Main` pinned first. The Plus button (Phosphor `Plus`, `cursor-pointer`) opens the create dialog. A footer shows `active / WORKBENCH_MAX_WORKTREES`; at the cap the Plus is disabled with a tooltip.

**`worktree-list-item.tsx`** — one row, selected when `id === activeWorktreeId`, click dispatches `WorktreeSwitched`:

- Name, and beneath it the branch in `font-mono text-muted-foreground` (`GitBranch` icon).
- **Ahead/behind or dirty**, from `git`: `↑{ahead} ↓{behind}` when clean, a `PencilSimple` dot when `isDirty`. Null `git` shows nothing (not "clean").
- **Unpushed badge** when `unpushedCommitCount > 0` — the signal `08` and `09` care about, and the delete guard's reason.
- **Running-agent spinner** (`CircleNotch`, `motion-safe:animate-spin`) when any session in this worktree is `running`, from an `agent-sessions-store` selector filtered by `worktreeId` — the rail shows a worktree is busy even while its tab is elsewhere.
- **Lifecycle**: `Materializing` dims the row with a spinner and disables selection; `Failed` shows a `Warning` icon and a **Retry** action.

**Context menu** (right-click via shadcn `context-menu`, with the same items behind a `DotsThree` kebab for discoverability and touch):

- **Delete** — starts the guarded delete flow; the confirm `AlertDialog` shows the `remove_blocked` counts. Hidden on `Main`.
- **Copy branch name** — `workbench/<slug>` to the clipboard, for pushing or a manual PR.
- **Open pull request** — a GitHub compare link for that branch, `${repository.htmlUrl}/compare/${defaultBranch}...workbench/<slug>?expand=1`, opened in a new tab (`ArrowSquareOut`). This is the "PR on GitHub, Submit on the platform" flow (`06`-business-platform); the workbench never creates the PR.

**`worktree-create-dialog.tsx`** (shadcn `dialog`) — a name `Input`, a base picker (`Main` default, or any active worktree), and a Create button. Create dispatches `WorktreeCreateRequested`, calls `createWorktree`, and closes; the rail shows the pending row immediately.

Phosphor icons only, semantic tokens only, `cursor-pointer` on every clickable, sub-components decomposed per the components rule. Installs the user approves first: `bunx shadcn@latest add context-menu` (right-click menu; `dialog`, `dropdown-menu`, `tooltip` already exist). `sonner` and `alert-dialog`: `sonner` lands in `06`; `alert-dialog` is added here if not already present.

---

## Telemetry wiring

`04` declared the kinds and moved `worktreeId` into the event envelope; `07` only emits.

| Kind | Source | Emitted when | Envelope / payload |
|---|---|---|---|
| `worktree_created` | daemon | `worktree.materialize` succeeds | `worktreeId` (env) = the new id; `{ slug, branchName, createdFromSha }` |
| `worktree_deleted` | daemon | `git worktree remove` succeeds | `worktreeId` (env); `{ slug, branchName }` |
| `worktree_switched` | browser | the rail activates a worktree (click or keyboard) | `worktreeId` (env) = the worktree switched **to**; `{}` |

`worktree_switched` goes through `useTelemetry()` from the rail's activation handler, not an effect and not on the programmatic switch that follows a delete — the same discipline `06` used for `tab_switched`. The envelope names the destination; `04` reconstructs the pair "from → to" from the previous `worktree_switched`, which is why the payload is empty. Rename emits nothing.

---

## Schema changes

None. `assessment_worktree` and the `worktree_status` enum ship in `03`; `07` inserts and soft-deletes rows and stamps the already-present `createdFromSha`. No table, column, enum, or index is added, so **there is no migration for this PR.**

---

## Files added / changed

| Path | Change |
|---|---|
| `src/lib/enums/workbench.ts` | `WorktreeLifecycle`, `WorkbenchWorktreesDispatchKind` (TS-only) |
| `src/lib/types/workbench.ts` | `WorktreeView`, `WorktreeGitStatus`, `WorktreeCreateResult`, `WorktreeBootstrap`, worktree dispatch types |
| `src/lib/constants/workbench.ts` | `WORKBENCH_MAX_WORKTREES` (8), `WORKBENCH_WORKTREE_SLUG_MAX_CHARS`, `WORKBENCH_WORKTREE_NAME_MAX_CHARS`, `WORKBENCH_WORKTREE_STATUS_INTERVAL_MS` |
| `src/lib/errors/workbench.ts` | `WorktreeLimitError`, `WorktreeDefaultProtectedError`, `WorktreeNotFoundError`; `WorktreeNotMaterializedError` if `06` did not add it |
| `src/lib/schemas.ts` | `worktreeGitStatusSchema`, worktree `control` kinds in the frame unions, `createWorktreeSchema`, `deleteWorktreeSchema`, `renameWorktreeSchema`, `confirmWorktreeMaterializedSchema` |
| `src/lib/helpers/workbench/slugify-worktree-name.ts`, `reduce-workbench-worktrees.ts` | **new**: pure, tested |
| `src/server/services/workbench/create-worktree.ts`, `delete-worktree.ts`, `rename-worktree.ts`, `confirm-worktree-materialized.ts`, `list-worktrees.ts` | **new** |
| `src/server/services/workbench/helpers.ts` (`06`'s) | `findWorktreeForCandidate` (worktree → assessment → `findAssessmentForCandidate`); slug dedupe against all rows |
| `src/app/dashboard/actions.ts` | `createWorktree`, `deleteWorktree`, `renameWorktree`, `confirmWorktreeMaterialized` |
| `src/stores/workbench-store.ts` (`06`'s) | `nextPendingWorktreeIndex`; wire the worktree reducer into `dispatch` |
| `src/hooks/use-workbench-socket.ts` (`03`'s) | route `worktree.*` control frames to the store |
| `src/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/components/*` | **new**: the three rail components; mount the rail in `02`'s left pane |
| `src/app/dashboard/(workbench)/…/workbench/page.tsx` (`02`'s) | load worktrees via `list-worktrees.ts` for the initial `WorktreesHydrated` |
| `sandbox-daemon/worktree/worktree-manager.ts`, `git-worktree-status.ts` | **new** |
| `sandbox-daemon/` control router (`03`'s) | `worktree.*` handlers; status-interval broadcaster; `/bootstrap` rebuild loop |
| `src/shadcn-components/context-menu.tsx`, `alert-dialog.tsx` | **new** (shadcn installs; `alert-dialog` only if absent) |
| `tests/unit/workbench/` | `slugify-worktree-name`, `reduce-workbench-worktrees` |

---

## Key decisions

**Postgres owns the record; the daemon materializes it.** The action inserts the row and dedupes the slug before the daemon hears anything, so `/bootstrap` can always answer and rebuild is a pure function of the rows. The browser never chooses a slug, branch, path, or base sha.

**Slug uniqueness spans deleted rows, because branch uniqueness does.** The remote branch outlives the worktree as evidence; reusing a slug would collide with it. One rule (`unique (assessmentId, slug)`) enforces both.

**The daemon guards deletion; the action performs it.** Only the sandbox can see dirty or unpushed work, so the confirm dialog is driven by a daemon frame and the row is not touched until the candidate confirms. The remote branch is never deleted.

**Materialize is idempotent; failure keeps the row.** No-op when the directory already sits on the branch, so retries and reconnect replays are safe, and rebuild is the same command with an existing remote branch. A failed materialize stays as a retryable rail item rather than vanishing.

**createdFromSha is stamped after materialize.** The starting commit only exists in the sandbox; a guarded null → value write records it, and a missing value falls back to `origin/<defaultBranch>` — the base the candidate almost always picked.

**Switching is a selector change, not a teardown.** Per-worktree state is keyed in the stores (`06`), and streams live outside React, so background worktrees keep working while off screen.

**Rename is display-only.** Slug, branch, and path are immutable so resume and evidence stay stable.

---

## Rejected alternatives

- **Separate clones per branch.** A `git worktree` shares the object store, materializes in one `add`, and needs one fetch. Separate clones multiply disk and fetches for nothing.
- **Deleting the remote branch on worktree delete.** It is the candidate's pushed work and the assessment's record; a PR opened from it must stay valid. Soft-delete the row, keep the branch.
- **Marking the row deleted on a materialize failure.** It discards the candidate's named intent for a transient git error; a retryable `Failed` state is kinder and idempotent.
- **A URL segment per worktree.** The active worktree is store state that survives reconnect and pause; a route param would fight the single-socket, single-page model and add a redirect on every switch.
- **Letting the browser pass the base sha or resolve the slug.** It reopens the authority hole `06` closed — a wrong base or a colliding slug would corrupt branches and evidence.
- **Auto-committing uncommitted work before delete or recreation.** It pollutes `assessment_commit` and the authorship metrics (`07`-business-platform) unless filtered everywhere like `baselineSha`. Warn-only is honest (README decision log).

---

## Verification

1. `bun run check` passes. `db:generate` emits nothing (no schema change).
2. Unit tests: `slugify-worktree-name` (accents, symbols, length cap, empty → a default); `reduce-workbench-worktrees` covers every action — pending append, temp→real rekey preserving position, materialize/fail lifecycle, git-status merge by id, remove reassigning `activeWorktreeId`, switch rejecting a non-`Ready` id, and hydrate.
3. Ask the user to start the stack and open a workbench (`02`/`06`). Create a worktree named "Feature X" from `Main`: the rail shows a spinner, then a `Ready` item on `workbench/feature-x`; the terminal in it starts on first open; `worktree_created` is recorded with `createdFromSha`.
4. Create a second worktree with a colliding name; confirm the slug becomes `feature-x-2`. Delete it, create it again; confirm the slug is `feature-x-3` (deleted rows reserve the slug) and no branch collision on push.
5. Run an agent session in each of two worktrees; switch between them and confirm both streams keep appending, tabs/terminal/diff swap, and the rail shows the running spinner on the background worktree. Confirm one `worktree_switched` per switch, naming the destination.
6. Make an uncommitted edit and a local commit in a worktree, then delete it: the dialog reports the dirty file and the unpushed commit counts; cancel — nothing changes; confirm — the worktree, its PTY, and its sessions close (`status = closed`), and `origin/workbench/<slug>` still exists on GitHub.
7. Try to delete `Main`: the action throws `WorktreeDefaultProtectedError` and the menu item is absent.
8. Reach the cap (8 worktrees): the Plus disables and `createWorktree` throws `WorktreeLimitError`.
9. Push a worktree's branch, then terminate and reopen the sandbox (`02`): confirm that worktree rebuilds from `origin/workbench/<slug>` with its commits intact, while an unpushed worktree rebuilds from `createdFromSha` and shows the recreation notice (`06`/`08`).
10. Force a materialize failure (e.g. a fetch outage): the rail item shows `Failed` with Retry; retry after connectivity returns succeeds without creating a duplicate directory.
11. Use the context menu: "Copy branch name" yields `workbench/<slug>`; "Open pull request" opens the correct GitHub compare URL in a new tab.
12. Inspect `assessment_session_event`: `worktree_created` and `worktree_deleted` carry the right `worktreeId` in the envelope and `slug`/`branchName` in the payload; each `worktree_switched` names the destination worktree.

---

## Open questions

- **createdFromSha stamped by the browser.** The concrete sha is resolvable only in the sandbox, so a browser-mediated `confirmWorktreeMaterialized` stamps it; a dropped connection leaves it null and rebuild falls back to `origin/<defaultBranch>`. A daemon → Hono write would close the gap but widens the daemon API surface the contract fixed in §6. Recommend accepting the fallback.
- **The `control` worktree command names.** `worktree.materialize` / `materialized` / `materialize_failed` / `remove` / `removed` / `remove_blocked` / `status`, and the `baseRef` and `force` fields, are new; the contract says only "07 adds worktree control commands" (§5). Named here for `03`'s owner to ratify.
- **`WorktreeGitStatus` and the status interval.** Defined here for the rail; `08` reuses it for the diff. The refresh cadence (`WORKBENCH_WORKTREE_STATUS_INTERVAL_MS`) versus event-driven recompute (on push / commit hooks, `03`) is a daemon-cost question — polling is simpler and off the interactive path, but a hook is fresher.
- **Base "from another worktree" takes the branch tip, not uncommitted edits.** This may surprise a candidate who expects a copy of their current state. A dialog note ("branches from the last commit") is the cheap fix; copying the working tree is not a git-native operation.
- **Cap value and visibility.** `WORKBENCH_MAX_WORKTREES = 8` is a guess; whether it is a product-visible limit is the README's open "Caps" question. Concurrent turns (`06`) and worktrees share that thread.
- **Deleting a worktree with a submitted PR.** Nothing stops it — the branch and PR survive, only the sandbox worktree goes. Whether the UI should warn when a worktree's branch is the assessment's `submissionPullRequestNumber` source is a `09` concern.
- **`WorktreeLifecycle` as client-only state versus a column.** Kept transient because `active`/`deleted` is the durable truth and materialization is per-sandbox. If two browsers ever edit at once (explicitly out of scope, README), a shared lifecycle column would be needed.
