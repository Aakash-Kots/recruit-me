# 02 — Sandbox platform

## Goal

Give a workbench assessment somewhere to run. This PR adds the `SandboxProvider`
seam and its E2B implementation, the `assessment_sandbox` table and its
lifecycle (lazy create, resume, recreate-if-gone, idle pause, terminate on
freeze), and the gated `(workbench)` route with a full-viewport, three-pane
resizable shell that shows bootstrapping, paused, and failed states. It also
introduces where the work happens — `assessment_brief.environment` and the
pinned `assessment.environment` — and disclosure **V2**, the acceptance text a
candidate agrees to before any behavioral capture exists.

Nothing renders a terminal, an agent, or a diff yet: the panes are placeholders
and the daemon is a health-check skeleton. `03` fills the daemon, the WebSocket,
and the panes; this PR proves the box comes up, pauses, resumes, and dies on
submit.

## Depends on

- `01` — the `(shell)` / `(workbench)` route-group split. `02` adds
  `src/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/` beside
  `(shell)/`. Paths this doc cites for existing candidate pages
  (`assessment-acceptance.tsx`, `assessment-progress.tsx`,
  `candidate-assessment-panel.tsx`) are their post-`01` homes under `(shell)/`.
- Existing: `assessment` / `assessment_brief` / `assessment_repository`
  (business-platform `06`); `lockAssessmentForCandidate` and
  `findAssessmentForCandidate` in `src/server/services/assessments/helpers.ts`;
  `transitionAssessment`; `resolveDisclosureVersion` and the versioned
  `ASSESSMENT_VISIBILITY_DISCLOSURES` in
  `src/lib/constants/assessments.ts`; the `freeze-repository.ts` freeze workflow.

---

## Where the candidate works

A brief author chooses, per brief, whether candidates clone to their own machine
(`local`, today's only behavior) or work in the browser (`workbench`). The choice
is pinned onto the assessment **at issue**, exactly as `briefVersion` already is,
so a later edit to the brief cannot silently move a live candidate into a
different environment or disclosure.

```text
brief.environment ──(issueAssessment pins it, like briefVersion)──► assessment.environment
                                                                          │
                                    acceptAssessment stamps disclosureVersion from it
                                                                          │
                                    workbench → V2 + Claude-subscription requirement
                                    local     → V1, unchanged
```

`AssessmentEnvironment` is a DB-backed enum in `src/lib/enums/assessments.ts`
(mirrored by the `assessment_environment` pgEnum), notNull with default `local`
on both columns. The default is what keeps every existing brief and assessment
`local` after the migration with no backfill.

**Brief editor.** `src/app/org/[orgSlug]/briefs/[briefId]/components/brief-editor.tsx`
gets a "Where the candidate works" control between the deadline row and the
`StackTagField` — a small two-option selector (shadcn `RadioGroup`, or a segmented
control) driven by `AssessmentEnvironment`, with one line of help under each
option ("Local: the candidate clones the repo" / "Workbench: the candidate works
in a browser sandbox on their own Claude subscription"). It threads `environment`
into `handleSave`'s `saveWorkspaceBrief` call. `updateBriefSchema` in
`src/lib/schemas.ts` gains `environment: z.enum(AssessmentEnvironment)`; the
`saveWorkspaceBrief` service persists it. `create-brief-form.tsx` needs no change
— a new brief takes the column default and the author sets it in the editor.

**Issue.** `issueAssessment` in `src/server/services/assessments/issue-assessment.ts`
copies `briefVersion: brief.version` into the insert today (line ~87). It gains
one sibling line, `environment: brief.environment`, in the same `.values({...})`.
That is the whole pin: the brief can change afterwards, the assessment cannot.

---

## Disclosure V2

`AssessmentDisclosureVersion` in `src/lib/enums/assessments.ts` currently holds
only `V1 = 1`. It gains `V2 = 2` (numeric, because `assessment.disclosure_version`
is an integer column — TS-only, no pgEnum, matching how V1 is stored).

A new entry is **appended** to `ASSESSMENT_VISIBILITY_DISCLOSURES` in
`src/lib/constants/assessments.ts` — never an edit to the V1 entry, per the
existing comment there. It reuses the `AssessmentVisibilityDisclosure`
`{ version, seen, notSeen }` shape, so every renderer already handles it:

```ts
{
  version: AssessmentDisclosureVersion.V2,
  seen: [
    "everything in the previous disclosure: milestones, and each pull request's title, description, size, files, commits, CI, reviews, and dates",
    "the prompts you send the AI agent, and how long you paused between them",
    "the agent's replies and the tools it ran on your behalf",
    "how long you spent reading each diff before moving on",
    "your manual edits: which files you saved by hand and how many lines changed",
    "the terminal commands you ran (the command line, never its output), with secrets removed",
    "which worktrees and branches you created and pushed",
  ],
  notSeen: [
    "anything you do outside the workbench, on your own machine or elsewhere",
    "your keystrokes, your screen, or the content of what you type — only counts, durations, and the prompts and commands themselves",
    "your Claude account, its billing, or any credential you connect",
  ],
}
```

`ASSESSMENT_VISIBILITY_DISCLOSURE_VERSION` (a single constant fixed at V1) no
longer identifies the version to show, because that now depends on the
assessment's environment. A pure helper
`src/lib/helpers/assessments/resolve-environment-disclosure-version.ts` maps
`AssessmentEnvironment → AssessmentDisclosureVersion`
(`workbench → V2`, `local → V1`); both the acceptance screen and
`acceptAssessment` call it, so what is shown and what is stamped cannot drift.

**Acceptance screen.** `AssessmentVisibilityDisclosure`
(`src/shared-components/assessment-visibility-disclosure.tsx`) hardcodes
`ASSESSMENT_VISIBILITY_DISCLOSURE_VERSION` when it looks up the entry. It takes a
`version: AssessmentDisclosureVersion` prop instead, and
`candidate-assessment-panel.tsx` passes
`resolveEnvironmentDisclosureVersion(detail.environment)` (this PR adds
`environment` to `AssessmentCandidateDetail` and `loadCandidateAssessment`).
`assessment-acceptance.tsx` renders one extra `Alert` above the acknowledgement
checkbox **only for workbench assessments**: that they will need to connect their
own Claude subscription to start, and cannot begin without one. The subscription
is a hard requirement (README assumption), stated here and enforced in `05` — the
sandbox does not exist at accept time, so acceptance can only warn, not verify.

**Stamping.** `acceptAssessment` in
`src/server/services/assessments/accept-assessment.ts` currently passes
`disclosureVersion: ASSESSMENT_VISIBILITY_DISCLOSURE_VERSION` to
`transitionAssessment`. It passes
`resolveEnvironmentDisclosureVersion(locked.environment)` instead — V2 for
workbench, V1 for local. Nothing else in the accept flow changes.

**Dashboard.** `toAssessmentDashboard` in
`load-assessment-dashboard.ts` switches on the resolved version; its comment
says adding a version "makes this stop compiling until someone states what that
version is allowed to carry." This PR states it: V2 renders the **same**
`AssessmentDashboard` shape as V1 (the GitHub-derived metrics), because the
behavioral rollup panel is `09`. Concretely the switch becomes
`case V1: case V2: return { disclosureVersion: version, hasActivity, metrics };`
— V2 changes nothing on screen today. `09` splits the cases and adds the
workbench panel keyed on V2.

---

## The provider seam

`src/server/sandbox/` holds a thin, swappable boundary so the rest of the app
never imports the E2B SDK directly.

```ts
// src/server/sandbox/sandbox-provider.ts
/** A cloud sandbox host, behind which E2B (and any successor) lives. */
export type SandboxProvider = {
  kind: SandboxProviderKind;
  create(input: CreateSandboxInput): Promise<SandboxHandle>;
  resume(providerSandboxId: string): Promise<SandboxHandle>;
  pause(providerSandboxId: string): Promise<void>;
  terminate(providerSandboxId: string): Promise<void>;
  readRuntimeStatus(providerSandboxId: string): Promise<SandboxRuntimeState>;
};
```

`SandboxHandle { providerSandboxId, daemonUrl }` and
`CreateSandboxInput { assessmentId, envs, timeoutMs }` are pure data types in
`src/lib/types/workbench.ts`. `SandboxProviderKind` (`e2b`, DB-backed) and
`SandboxRuntimeState` (`running` | `paused` | `gone`, TS-only — a runtime probe,
distinct from the persisted `WorkbenchSandboxStatus`) live in
`src/lib/enums/workbench.ts`.

`resolve-sandbox-provider.ts` returns the single provider instance for a given
`SandboxProviderKind`; today the only arm is E2B. It is the one place the E2B
client is constructed from `env.E2B_API_KEY`, so a second provider is a new arm,
not a scatter of `new` calls.

### E2B implementation

`e2b-sandbox-provider.ts` wraps the `e2b` SDK. **Every SDK method name, option
key, and limit below is what the design needs conceptually — verify each against
the pinned `e2b` version before writing it**, because E2B's API has churned
across majors.

```text
create(input)
  const sandbox = await Sandbox.create(env.E2B_WORKBENCH_TEMPLATE_ID, {
    envs:     input.envs,                      // per-sandbox secrets + ids
    metadata: { assessmentId, sandboxId },     // for dashboard/reconciliation
    timeoutMs: input.timeoutMs,                // auto-pause backstop, see below
  });
  // Daemon is NOT the template's start command — see "Why start the daemon
  // after create". Start it now, with the create-time envs:
  await sandbox.commands.run("bun run /home/user/daemon/index.ts", {
    background: true,
    envs: input.envs,
  });
  return { providerSandboxId: sandbox.sandboxId, daemonUrl: `https://${sandbox.getHost(WORKBENCH_DAEMON_PORT)}` };

resume(id)      → Sandbox.resume(id) (or connect), re-read getHost → fresh daemonUrl
pause(id)       → sandbox.pause()
terminate(id)   → sandbox.kill()
readRuntimeStatus(id) → list/getInfo → running | paused | gone (not found = gone)
```

`getHost(port)` returns E2B's public hostname for a forwarded port; the daemon
listens on `WORKBENCH_DAEMON_PORT` inside the box, and `https://<host>` is the
origin the browser opens a WebSocket to in `03`. The E2B `timeoutMs` is a
backstop that auto-pauses an abandoned box even if our cron never runs; the cron
(below) is the primary idle-pause path — **verify E2B still auto-pauses rather
than kills on timeout, and the current limits, before relying on it.**

### Why start the daemon after create, not as a template start command

An E2B template can declare a start command that runs while the template image is
**built** — it is what the create-time snapshot is taken *after*. That snapshot
predates any per-sandbox `envs`: the daemon token, the derived access secret, the
assessment and sandbox ids all come into existence only at `create()`. A template
start command would therefore boot a daemon with none of its secrets. Starting
the daemon with a background `commands.run(..., { envs })` immediately after
create is what puts the secrets **only** in that process's environment, never
baked into a shared image. `03`'s clone happens the same way (in the daemon),
streamed back as `control` bootstrap frames.

---

## Sandbox lifecycle

One `assessment_sandbox` row per assessment is *live* at a time, where live means
`status ∈ {creating, running, paused}`. A partial unique index enforces that at
the database, and a row lock serializes the openers that race for it.

### Opening: `open-workbench.ts`

`openWorkbench({ userId, assessmentId })` is a service called by a candidate
server action in `src/app/dashboard/actions.ts`. It returns
`{ sandboxStatus: WorkbenchSandboxStatus, daemonUrl: string | null }`. `03` adds
`accessToken` to the return (the short-TTL WS token is minted in `03`/`05`); `02`
returns only the status and the URL.

```text
openWorkbench({ userId, assessmentId })
  db.transaction:                                  // short: read + insert only
    a = lockAssessmentForCandidate({ userId, assessmentId })   // FOR UPDATE
        null                     → AssessmentNotFoundError
        status ≠ in_progress     → WorkbenchNotOpenableError
        environment ≠ workbench  → WorkbenchNotOpenableError
    s = findLiveSandbox({ assessmentId })          // creating|running|paused
        none                     → insert { status: creating, lastActiveAt: now }; plan = create
        creating (stale > CREATE_TIMEOUT, no providerSandboxId)
                                 → mark failed; insert creating;            plan = create
        creating (fresh)         → plan = report        // another opener is mid-create
        paused                   → plan = resume
        running                  → plan = verify
  // outside the lock — the E2B call is slow; the lock only fences the row choice
  switch plan:
    create : token = randomDaemonToken(); envs = buildSandboxEnvs(...)
             handle = provider.create({ assessmentId, envs, timeoutMs })
             update s → running { providerSandboxId, daemonUrl, daemonTokenHash: sha256(token) }
    resume : handle = provider.resume(s.providerSandboxId)
             update s → running { daemonUrl: handle.daemonUrl, pausedAt: null, lastActiveAt: now }
    verify : provider.readRuntimeStatus(s.providerSandboxId)
               running → touch lastActiveAt; reuse daemonUrl
               paused  → resume (as above)
               gone    → update s → terminated { reason: provider_gone }; then create
    report : return { sandboxStatus: creating, daemonUrl: null }
  return { sandboxStatus: running, daemonUrl }
```

- **Concurrency.** Two tabs opening at once cannot make two sandboxes. The second
  transaction blocks on the assessment's `FOR UPDATE` lock (the
  `lockAssessmentForCandidate` precedent — the row lock is why we lock the
  *assessment*, which always exists, rather than the sandbox, which may not).
  When it proceeds it sees the `creating` row the first tab inserted and takes the
  `report` (or `verify`) path. The partial unique index
  `WHERE status IN ('creating','running','paused')` is the belt-and-suspenders
  backstop: even a lock that was somehow bypassed cannot commit a second live row.
- **The E2B call is outside the transaction.** Holding a row lock across a
  multi-second network call would serialize unrelated openers and tie the lock's
  fate to E2B latency. The `creating` row inserted inside the txn is the fence;
  the create happens after commit and flips the row to `running`.
- **Recreate-if-gone.** A pause that outlived E2B's retention (README treats this
  as the rare exception) reads back `gone`. The row is marked `terminated` with
  reason `provider_gone` and a fresh box is created; the daemon rebuilds from the
  remote branches in `03`, and unpushed work is lost (`08` warns about this).
- `openWorkbench` also touches `lastActiveAt` on every open, so reopening a box
  the cron is about to pause keeps it alive. From `03` onward it additionally
  ensures the default `assessment_worktree` row exists; `02` does not create it.

### Idle pause and termination

- **Pause.** `pause-sandbox.ts` exports `pauseSandbox({ assessmentId })`:
  `provider.pause(providerSandboxId)`, then update `running → paused` with
  `pausedAt = now`. Called by the cron below.
- **Terminate.** `terminate-sandbox.ts` exports
  `terminateSandbox({ assessmentId, reason: SandboxTerminationReason })`: find the
  live row, `provider.terminate(...)`, update `→ terminated` with
  `terminatedAt = now`. **Idempotent**: no live row is a no-op (a local
  assessment, or an already-terminated one, terminates cleanly to nothing). Called
  by the freeze workflow and the cron's terminal sweep.

### Server-emitted lifecycle events (wired by 04)

`04` owns `assessment_session_event` and `recordServerSessionEvent`, and its
"Server-emitted events" table says these four kinds are "Emitted by (02's code)"
and "retro-wired into 02's services." So `02` ships each status change as a
**guarded update that returns the changed row** — `creating → running`,
`paused → running`, `running → paused`, `* → terminated` — and takes an optional
`database`/transaction, so `04` can drop a `recordServerSessionEvent` call into
the same transaction, firing only when the update returned a row. `02` itself
emits no events (the table does not exist yet). This ordering — `04` depends on
`02` but edits `02`'s files — is called out in Open questions.

### Secrets injected into the box

`buildSandboxEnvs` (in the workbench service `helpers.ts`) assembles the `envs`
map for `provider.create`. `02` injects:

- `WORKBENCH_DAEMON_TOKEN` — a fresh random token (`crypto.randomBytes`),
  plaintext, so the daemon can authenticate to Hono in `03`. Only its
  `sha256` hex is persisted, in `assessment_sandbox.daemonTokenHash`; `03`'s
  `sandbox-auth` middleware hashes the incoming bearer and matches a live row.
- `WORKBENCH_SANDBOX_ACCESS_SECRET` — the per-sandbox secret derived
  `HMAC-SHA256(env.WORKBENCH_DAEMON_SECRET, sandboxId)` (contract §2). The **root**
  `WORKBENCH_DAEMON_SECRET` never enters a box; a candidate reading their own env
  finds only a secret scoped to their own sandbox, so a forged WS token can only
  ever address their own box. `03`/`05` use this secret to verify the browser's
  WebSocket-upgrade token; `02` only injects it.
- `assessmentId`, `sandboxId` — so the daemon can label everything it sends.

`WORKBENCH_API_PUBLIC_URL` (the Hono origin, contract §2) is `03`'s: the skeleton
daemon does not call Hono, so `02` does not inject it. Derivation and token
generation live in the workbench service `helpers.ts`
(`deriveSandboxAccessSecret`, `generateDaemonToken`), server-only via
`node:crypto`, never in `src/lib/`.

---

## The daemon skeleton

A new top-level `sandbox-daemon/` with its own `package.json` (it runs inside the
box, imports only bundle-safe `src/lib/**`). `02` ships the skeleton that proves
the box boots and answers; `03` builds the real daemon (WebSocket, clone,
terminal).

| Path | Role in `02` |
|---|---|
| `sandbox-daemon/package.json` | Own manifest; `bun` runtime; a `build:template` script wrapping the E2B CLI |
| `sandbox-daemon/index.ts` | Bun HTTP server on `WORKBENCH_DAEMON_PORT` serving `GET /health` → `{ data: { daemonVersion } }`; `daemonVersion` from a `sandbox-daemon/version.ts` constant |
| `sandbox-daemon/e2b/Dockerfile` | Base image with `bun`, `git`, the Claude Code CLI; daemon copied to `/home/user/daemon`; runs as the unprivileged `user`, not root |
| `sandbox-daemon/e2b/e2b.toml` | E2B template config (template name/id, Dockerfile ref); **no** start command, per the reasoning above |
| `sandbox-daemon/e2b/build-template.ts` | Builds and publishes the template via the `e2b` CLI, prints the resulting id to set as `E2B_WORKBENCH_TEMPLATE_ID` |

**Non-root `user`.** `06` runs the agent with `permissionMode: "bypassPermissions"`
and a real shell with open egress; the sandbox *is* the permission boundary
(README Constraint 3). Running the daemon and its children as the unprivileged
`user` (E2B's default non-root user) rather than root is what keeps
bypass-everything scoped to a box that holds only the candidate's own repo and
their own credentials. `03` and `06` rely on this being true from the template.

**Where the build script lives.** `sandbox-daemon/e2b/build-template.ts`, invoked
by `bun run build:template` from `sandbox-daemon/`, not `scripts/dev/`.
`scripts/dev/` is the local dev-stack launchers (`run-dev-stack`, `run-next`,
`copy-pdf-assets`); publishing a container image to E2B is an infrastructure step
that belongs beside the `Dockerfile` and `e2b.toml` it builds, and needs the
daemon's own dependency tree, not the web app's.

---

## Inngest: pausing and terminal cleanup

`workbench-pause-idle-sandboxes` — a cron every five minutes — is the primary
idle-pause path and the sweep for sandboxes whose assessment has ended.

```text
workers/workflows/workbench/pause-idle-sandboxes.ts
  id: "workbench-pause-idle-sandboxes"   retries: 3   trigger: { cron: "*/5 * * * *" }
  step.run("pause-idle")      → executePauseIdleSandboxesActivity
       running rows with lastActiveAt < now − WORKBENCH_IDLE_PAUSE_MS,
       whose assessment is in_progress → pauseSandbox each; returns { pausedCount }
  step.run("terminate-ended") → executeTerminateEndedSandboxesActivity
       live rows whose assessment status is terminal
                                        → terminateSandbox({ reason: assessment_closed }); { terminatedCount }
```

- The `(status, lastActiveAt)` index on `assessment_sandbox` is what makes the
  idle scan cheap. `WORKBENCH_IDLE_PAUSE_MS` is 15 minutes (contract §7).
- `03`'s heartbeat (`POST /heartbeat`) keeps `lastActiveAt` fresh while a client
  is connected or a turn is running; `openWorkbench` touches it on every open. In
  `02`, before the heartbeat exists, `lastActiveAt` is set at create/resume and a
  box pauses 15 minutes after it was opened — acceptable for the lifecycle proof.
- Activities live in `workers/activities/workbench/` and call the `pauseSandbox` /
  `terminateSandbox` services; they return counts only (Inngest step-output rule).
  The function is registered in `workers/workflows/functions.ts`. The event
  constant is not needed — a cron trigger carries no event name — but if a manual
  trigger is wanted, `INNGEST_EVENT_WORKBENCH_*` constants go in
  `src/lib/constants/inngest-events.ts`. **Verify the `{ cron }` trigger shape
  against the pinned Inngest v3 SDK.**

### Terminate on freeze

`freeze-repository.ts` runs on submit and on cancel-while-in-progress. It gains a
new final step so a frozen assessment's box does not keep running (or keep
costing) after the work is sealed:

```text
  step.run("downgrade-collaborator") → …            (unchanged)
  step.run("mark-frozen")            → …            (unchanged)
  step.run("terminate-sandbox")      → executeTerminateSandboxActivity({ assessmentId, reason: assessment_frozen })
```

Placed last, after the repository is frozen, and idempotent by
`terminateSandbox`'s no-op-when-absent contract: a local assessment reaches this
step and terminates nothing. A replay re-runs it harmlessly. The existing steps'
idempotency is untouched.

---

## UI

The `(workbench)` surface is a full-viewport shell that escapes the dashboard
chrome (why `01` exists).

### Gate — `workbench/layout.tsx`

A server component. It calls a `loadWorkbench({ userId, assessmentId })` read
(workbench service) and **redirects to the assessment detail page**
(`${AppRoute.Assessments}/${assessmentId}`) unless all three hold: the candidate
owns the assessment, `status === in_progress`, and `environment === workbench`.
Otherwise it renders an `h-dvh` flex column: the 40px header and `{children}`.
`06` mounts `<Toaster />` here; `04` mounts its telemetry provider here. `02`
keeps it minimal.

### Header (40px)

A slim `h-10` bar: the brief title; a back link to the detail page; a "Create pull
request" link to the GitHub compare page
(`${repository.htmlUrl}/compare`, refined to the default worktree branch in `03`);
pane toggles for the worktree rail / terminal drawer / diff panel; a connection
status pill reflecting the sandbox status (`Setting up…` / `Connected` /
`Paused` / `Failed` — the live WebSocket status is `03`); and, while
`assessment_repository.status = provisioned`, an "Accept the GitHub invitation"
prompt (the workbench runs on installation tokens before the candidate accepts,
but they cannot open their PR until they do — the same prompt
`assessment-progress.tsx` shows).

### Panes — `workbench-shell.tsx`

A `"use client"` component using the shadcn `resizable` primitive
(`bunx shadcn@latest add resizable`, which pulls `react-resizable-panels`):

```text
┌ header (h-10) ───────────────────────────────────────────────┐
├───────────┬───────────────────────────────────┬──────────────┤
│ worktree  │  tab surface (placeholder)         │  diff panel  │
│ rail      │ ─────────────────────────────────  │ (placeholder)│
│ (collapse)│  terminal drawer (placeholder)     │  (collapse)  │
└───────────┴───────────────────────────────────┴──────────────┘
   autoSaveId="workbench-panes"  → layout persists across reloads
```

Left rail and right diff panel are collapsible; the center is a vertical group
(tab surface over a collapsible terminal drawer). Every pane is an empty
placeholder with a one-line "arrives in 03/06/07/08" note. The shell renders one
of four states off the sandbox status returned by `openWorkbench`:

- **bootstrapping** (`creating`) — a centered spinner, "Setting up your
  workbench". The client calls the `openWorkbench` action on mount; on `creating`
  it polls/retries until `running`.
- **running** — the panes above.
- **paused** — "Your workbench is paused" with a "Reopen" button that calls
  `openWorkbench` (which resumes).
- **failed** — the error with a "Retry" button (calls `openWorkbench`, which
  recreates a gone box).

### Store — `src/stores/workbench-store.ts`

The repo's first Zustand store (zustand is already a dependency). `02` creates it
minimal, with two slices the shell and `04` need:

- **connection** — `sandboxStatus`, `daemonUrl`.
- **paneLayout** — `isWorktreeRailOpen`, `isTerminalOpen`, `isDiffPanelOpen`,
  written by the panes' `onCollapse`/`onExpand` handlers. `04`'s telemetry
  provider subscribes to this slice to emit `panel_toggled` / `terminal_toggled`,
  and `08`'s dwell hook reads `isDiffPanelOpen`. (Doc `04` explicitly asks `02`
  to add this slice.)

`06` grows the store to its full shape (worktrees, tabs, editor buffers, diff
state). Toggles here are plain setters, not a reducer — there is no logic to test
yet; `06`'s slices adopt the `reduce-*` discipline.

### Candidate detail CTA

`assessment-progress.tsx` gains an "Open workbench" primary button — a `Link` to
`buildWorkbenchRoute({ assessmentId })` — shown only when
`detail.status === in_progress` **and** `detail.environment === Workbench`. Local
assessments never see it. This requires `environment` on
`AssessmentCandidateDetail` and `loadCandidateAssessment` (also used by the
disclosure resolution above).

### Route helper

`src/lib/helpers/routes/build-workbench-route.ts`, following
`build-org-route.ts`:

```ts
/** The path of one assessment's workbench surface. */
export function buildWorkbenchRoute({ assessmentId }: BuildWorkbenchRouteInput): string {
  return `${AppRoute.Assessments}/${encodeURIComponent(assessmentId)}/workbench`;
}
```

No new `AppRoute` entry is needed: like the workspace routes, the dynamic
`[assessmentId]` segment cannot be spelled by an enum, so the helper composes it
from `AppRoute.Assessments`. `src/middleware.ts` already gates every `/dashboard`
prefix (its `PROTECTED_ROUTES` includes `AppRoute.Dashboard`), so the workbench
route is protected without change — `01` confirmed this.

---

## Schema changes

`src/server/db/schema.ts`. New pgEnums beside the assessment enums, the two
`environment` columns, and `assessment_sandbox`. Row type in
`src/server/db/types.ts`; TS enums in `src/lib/enums/{assessments,workbench}.ts`.

```ts
export const assessmentEnvironmentEnum = pgEnum("assessment_environment", ["local", "workbench"]);
export const sandboxProviderEnum = pgEnum("sandbox_provider", ["e2b"]);
export const workbenchSandboxStatusEnum = pgEnum("workbench_sandbox_status", [
  "creating", "running", "paused", "terminated", "failed",
]);

// added to assessmentBrief and assessment columns:
environment: assessmentEnvironmentEnum("environment").notNull().default("local"),

export const assessmentSandbox = pgTable(
  "assessment_sandbox",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    assessmentId: text("assessment_id").notNull()
      .references(() => assessment.id, { onDelete: "cascade" }),
    provider: sandboxProviderEnum("provider").notNull(),
    // Null in the brief `creating` window before provider.create() returns.
    providerSandboxId: text("provider_sandbox_id"),
    status: workbenchSandboxStatusEnum("status").notNull().default("creating"),
    // Refreshed on resume: E2B may hand back a new host.
    daemonUrl: text("daemon_url"),
    // sha256 hex of the random per-sandbox daemon token; plaintext only injected.
    daemonTokenHash: text("daemon_token_hash"),
    daemonVersion: text("daemon_version"),
    lastActiveAt: timestamp("last_active_at").notNull().defaultNow(),
    pausedAt: timestamp("paused_at"),
    terminatedAt: timestamp("terminated_at"),
    failureReason: text("failure_reason"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (table) => [
    // At most one live sandbox per assessment — the concurrency backstop.
    uniqueIndex("assessment_sandbox_live_idx")
      .on(table.assessmentId)
      .where(sql`status in ('creating', 'running', 'paused')`),
    // The idle-pause cron scans this.
    index("assessment_sandbox_status_active_idx").on(table.status, table.lastActiveAt),
  ],
);
```

`daemonVersion` ships now but is populated in `03` (from the daemon's
`sandbox_booted`); `02` leaves it null. Cascade from `assessment` follows the
house rule — deleting a candidate takes their sandbox rows with them; terminating
a sandbox deletes nothing (the row is history).

> After editing `schema.ts`, tell the user to run `bun run db:generate` and then
> `bun run db:migrate`. Do not run them here.

### Environment variables

`src/env.ts` server section and `.env.example` gain three (contract §2):

- `E2B_API_KEY` — `z.string().min(1)`.
- `E2B_WORKBENCH_TEMPLATE_ID` — `z.string().min(1)`.
- `WORKBENCH_DAEMON_SECRET` — `z.string().min(1)`; the root secret the per-sandbox
  access secret is derived from, and which **never** enters a box.
  `.env.example` documents generating it with `openssl rand -hex 32`.

`WORKBENCH_API_PUBLIC_URL` is `03`'s and `INTEGRATION_ENCRYPTION_KEY` is `05`'s —
neither is added here.

### Packages

`e2b` (the sandbox SDK) — a new dependency; **the user approves the install.**
shadcn `resizable` via `bunx shadcn@latest add resizable` (pulls
`react-resizable-panels`). `zustand` is already installed.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | Three pgEnums; `environment` on `assessment_brief` and `assessment`; `assessment_sandbox` table |
| `src/server/db/types.ts` | `AssessmentSandbox` row type |
| `src/lib/enums/assessments.ts` | `AssessmentEnvironment`; `AssessmentDisclosureVersion.V2` |
| `src/lib/enums/workbench.ts` | **New** — `SandboxProviderKind`, `WorkbenchSandboxStatus`, `SandboxRuntimeState`, `SandboxTerminationReason` |
| `src/lib/types/workbench.ts` | **New** — `SandboxHandle`, `CreateSandboxInput`, `OpenWorkbenchResult`, workbench view models |
| `src/lib/errors/workbench.ts` | **New** — `WorkbenchNotOpenableError`, `SandboxProvisionError` |
| `src/lib/constants/workbench.ts` | **New** — `WORKBENCH_DAEMON_PORT`, `WORKBENCH_IDLE_PAUSE_MS`, `WORKBENCH_SANDBOX_CREATE_TIMEOUT_MS`, `WORKBENCH_SANDBOX_TIMEOUT_MS` |
| `src/lib/constants/assessments.ts` | Append the V2 entry to `ASSESSMENT_VISIBILITY_DISCLOSURES` |
| `src/lib/helpers/assessments/resolve-environment-disclosure-version.ts` | **New** — environment → disclosure version |
| `src/lib/helpers/routes/build-workbench-route.ts` | **New** — the workbench path |
| `src/lib/schemas.ts` | `environment` on `updateBriefSchema`; open-workbench action schema |
| `src/server/sandbox/{sandbox-provider,e2b-sandbox-provider,resolve-sandbox-provider}.ts` | **New** — seam, E2B impl, resolver |
| `src/server/services/workbench/{open-workbench,pause-sandbox,terminate-sandbox,load-workbench,helpers}.ts` | **New** — lifecycle + reads |
| `src/server/services/assessments/{issue-assessment,accept-assessment}.ts` | Pin `environment` at issue; stamp V2 on accept |
| `src/server/services/assessments/load-assessment.ts` | `environment` on `AssessmentCandidateDetail` |
| `src/server/services/assessment-activity/load-assessment-dashboard.ts` | Add `V2` to the disclosure switch (same shape as V1) |
| `sandbox-daemon/{package.json,index.ts,version.ts,e2b/{Dockerfile,e2b.toml,build-template.ts}}` | **New** — health skeleton + template |
| `workers/workflows/workbench/pause-idle-sandboxes.ts` | **New**; registered in `functions.ts` |
| `workers/activities/workbench/{pause-idle-sandboxes,terminate-ended-sandboxes,terminate-sandbox}.ts` | **New** |
| `workers/workflows/assessments/freeze-repository.ts` | New `terminate-sandbox` step |
| `src/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/{layout,page}.tsx` + `components/workbench-shell.tsx` | **New** — gated shell |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-progress.tsx` | "Open workbench" CTA (workbench only) |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/{assessment-acceptance,candidate-assessment-panel}.tsx` | V2 disclosure + subscription note |
| `src/shared-components/assessment-visibility-disclosure.tsx` | Take a `version` prop |
| `src/app/org/[orgSlug]/briefs/[briefId]/components/brief-editor.tsx` | "Where the candidate works" selector |
| `src/app/dashboard/actions.ts`, `src/app/org/[orgSlug]/actions.ts` | `openWorkbench` action; `environment` on brief save |
| `src/stores/workbench-store.ts` | **New** — connection + paneLayout slices |
| `src/env.ts`, `.env.example` | Three env vars |
| `tests/unit/workbench/*.test.ts` | `resolveEnvironmentDisclosureVersion`, `buildWorkbenchRoute`, the open-workbench plan chooser |

---

## Key decisions

**Environment is pinned at issue, not read live from the brief.** A brief author
editing `environment` after issuing must not move a live candidate between
disclosures or runtimes. This is exactly the `briefVersion` precedent, one line in
`issueAssessment`.

**Disclosure V2 is an append, and the version is derived from environment.** The
constant array is never edited (the existing invariant); the acceptance screen and
the stamp share one pure resolver so a workbench assessment can never show V1 and
store V2, or vice versa.

**One live sandbox, enforced twice.** The assessment row lock serializes openers;
the partial unique index is the database-level guarantee that survives a bug in
the lock path. The slow E2B call sits outside the transaction so the lock is held
only for a read and an insert.

**Secrets live in the process env, never the image.** The daemon is started after
create with per-sandbox `envs`, because a template start command snapshots before
those envs exist. Only the daemon token's hash is persisted; only a per-sandbox
*derived* secret enters the box.

**Terminate on freeze and on assessment end.** A frozen or cancelled assessment
should not leave a billable box running. The step is idempotent and no-ops for
local assessments, so it is safe to add unconditionally to the shared freeze
workflow.

**`02` structures the lifecycle updates for `04` to wire.** Rather than inventing a
temporary event mechanism, `02` makes each transition a guarded, row-returning
update in a composable transaction; `04` adds the `recordServerSessionEvent`
calls when its table exists.

---

## Rejected alternatives

- **Provision the sandbox at acceptance.** The box would sit paused (or expire)
  for the whole deadline window before the candidate ever opens it, and a
  candidate who never starts would still cost a create. Lazy-on-open ties compute
  to intent.
- **A daemon started by the template's start command.** Simpler to configure, but
  it snapshots before the per-sandbox secrets exist, so the daemon would boot with
  no token and no access secret. Non-starter for the security model.
- **Hold the assessment lock across `provider.create()`.** Correct but serializes
  every opener behind one E2B round trip and couples the lock to provider latency.
  The `creating` fence row plus the unique index get the same guarantee with a
  sub-millisecond lock.
- **A `workbench` boolean instead of an enum.** A boolean cannot grow a third
  environment and violates the enums-over-magic rule; `assessment_environment` can
  add a value without a column change.
- **Auto-commit uncommitted work on pause.** Would pollute `assessment_commit` and
  the authorship metrics unless filtered everywhere like `isBaseline`. `08` warns
  about stale uncommitted work instead; revisit only if loss actually bites
  (README decision log).

---

## Verification

1. `bun run check` passes: lint, tests, build, typecheck. `db:generate` emits the
   three enums, the two `environment` columns, and `assessment_sandbox` with both
   indexes.
2. Unit tests: `resolveEnvironmentDisclosureVersion` (workbench→V2, local→V1),
   `buildWorkbenchRoute`, and the open-workbench plan chooser (none→create,
   fresh-creating→report, stale-creating→recreate, paused→resume, running→verify,
   gone→recreate) driven as a pure function over row fixtures.
3. **Local-mode regression** — the whole point of the default. Issue and accept a
   `local` brief: the acceptance screen shows the V1 disclosure with no
   subscription note, `assessment.disclosureVersion` is `1`, no "Open workbench"
   CTA appears, and `load-assessment-dashboard` renders exactly as on `main`.
4. Set a brief to `workbench` in the editor, issue it, confirm the assessment
   pins `environment = workbench`; accept and confirm the V2 disclosure text and
   the Claude-subscription note render, and `disclosureVersion` stamps `2`.
5. Ask the user to start the stack. Open the workbench for an `in_progress`
   workbench assessment. In the **E2B dashboard**, confirm a sandbox appears with
   the assessment/sandbox metadata; `curl https://<host>/health` returns the
   daemon version; the row is `running` with a `daemonUrl` and a
   `daemonTokenHash`.
6. Leave it idle past `WORKBENCH_IDLE_PAUSE_MS`; confirm the cron pauses it (row
   `paused`, `pausedAt` set, E2B shows paused). Reopen; confirm it resumes to
   `running` with a refreshed `daemonUrl`.
7. Open two browser tabs on the same workbench at once; confirm exactly one
   sandbox is created (one live row; the unique index holds).
8. Submit the assessment; confirm the freeze workflow's `terminate-sandbox` step
   kills the box (E2B shows terminated, row `terminated`). Repeat via cancel.
9. Terminate a box out-of-band in the E2B dashboard, then reopen: confirm the row
   goes `terminated (provider_gone)` and a fresh box is created.
10. Gate checks: as a non-owner, and for a `local` or non-`in_progress`
    assessment, loading the workbench URL redirects to the detail page.

---

## Open questions

- **`SandboxTerminationReason` ownership — settled.** The contract (§4) nominally
  assigned this enum to `04`, but `02`'s terminate and recreate paths need a typed
  reason first (`assessment_frozen`, `assessment_closed`, `provider_gone`). Since `02`
  ships before `04`, `02` declares it in `src/lib/enums/workbench.ts` with those exact
  values and `04` reuses it for the `sandbox_terminated` payload — declared once, in
  `02`.
- **`SandboxRuntimeState` is not in the contract's enum list.** The provider probe
  needs `running | paused | gone`, which is distinct from the persisted
  `WorkbenchSandboxStatus`. Added as a TS-only enum in `02`; flagging so `04`'s
  enum inventory does not re-invent it.
- **The `04`↔`02` wiring direction.** `04` depends on `02` yet edits `02`'s
  lifecycle services to add `recordServerSessionEvent`. That is workable but means
  `02`'s services are not "done" until `04` lands. An alternative is for `02` to
  ship a no-op event sink it later swaps — heavier, and rejected here in favor of
  the guarded-update seam. Confirm the direction across both docs.
- **daemonVersion before `03`.** `02` leaves it null and cannot verify the
  daemon's reported version end-to-end (no `sandbox_booted` yet); the `/health`
  curl in verification is the stand-in. Fine if `03` follows immediately.
- **Idle window before the heartbeat.** Until `03`'s heartbeat, `lastActiveAt` only
  moves on open, so a box pauses 15 minutes after opening even if the candidate is
  reading the brief in another tab. Acceptable for the lifecycle proof; noted so it
  is not mistaken for a bug during `03`.
