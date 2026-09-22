# 07 — Working topology

## Goal

Capture the candidate's real working topology so a recruiter can reconstruct exactly how they worked, not just that they worked. After this PR an own-harness assessment records the real git branch of every session, one `assessment_worktree` row per real git worktree instead of one synthetic row per assessment, the base branch and merge-base each worktree was cut from, and the sub-agent session tree with a parent link on every child. Git topology is read on the candidate's machine by the capture CLI shelling out to read-only git on `SessionStart`; the sub-agent tree flows through both the zero-install http endpoint and the CLI. All four dimensions are disclosed under a new **V4**.

> **Revised by [08](08-committed-claude-capture.md):** [08b](08b-full-hook-set-and-subagents.md) ships dim 4 (the sub-agent tree) and its schema; [08d](08d-working-tree-snapshots.md) ships dims 1–3 without the CLI through a committed snapshot script that sends this doc's git context. This doc remains the CLI transport for dims 1–3. 08a takes disclosure V4 and each later 08 PR takes the next version, so this doc's V4 becomes the next free version when it ships.

## Depends on

- 01 for the environment, harness source, push token, ingest edge, and the session/worktree upsert this doc rewrites: `src/server/services/harness/ensure-harness-agent-session.ts`, `src/server/services/workbench/ensure-default-worktree.ts`, `src/server/services/workbench/ingest-telemetry-batch.ts`, `harnessSessionInputSchema` and `harnessTelemetryBatchSchema` in `src/lib/schemas.ts`.
- 02 for the hook schema and mapper: `claudeHookEventSchema`, `src/lib/helpers/harness/map-claude-hook-event.ts`, `src/server/services/harness/ingest-claude-hook-event.ts`, and the endpoint in `server/routes/harness.ts`.
- 03 is **required for dims 1–3 (git topology)**: only the CLI runs on the candidate's machine, so only it can read git. Dim 4 (the sub-agent tree) needs no client code and ships on both transports. Existing CLI anchors: `harness-cli/commands/hook.ts`, `harness-cli/session/session-state.ts`, `harness-cli/spool/spool-file.ts`, `harness-cli/spool/flush-spool.ts`.
- Existing: `AssessmentDisclosureVersion` (`src/lib/enums/assessments.ts`), `ASSESSMENT_VISIBILITY_DISCLOSURES` (`src/lib/constants/assessments.ts`), `src/lib/helpers/assessments/resolve-environment-disclosure-version.ts`.

---

### 1. Git topology is a CLI-only capability, and this doc says so first

The server can never run git against the candidate's repo — the repo is not on our machine. The only own-harness path with code on the candidate's machine is the doc-03 CLI, so dims 1–3 are captured there, on `SessionStart`, and ride the telemetry batch's `sessions[]` as a new git-context shape. A zero-install http candidate keeps 01's single default worktree with the repository default branch; the recruiter coverage note from 06 already labels that data self-reported and now also says the working topology was not resolved. Dim 4 is different: `agent_id` is in every hook payload, so recording the sub-agent tree only means no longer dropping it — at `server/routes/harness.ts:125` for the http path and `harness-cli/commands/hook.ts:214` for the CLI.

### 2. Schema deltas

`assessment_worktree` (`src/server/db/schema.ts:1345-1377`) gains four nullable columns and one partial unique index. `git_worktree_key` is the stable identity of a real git worktree — the sha256 of its git-common-dir joined with its top-level path — so two shells in one clone collapse to one row while a linked worktree or a second clone does not. `branch_name` stays NOT NULL and now carries the candidate's real branch, or the literal `"(detached)"` when HEAD is detached; `created_from_sha` is set to the git merge-base for harness worktrees instead of `assessment_repository.baselineSha`; `slug` is derived deterministically as `w-` plus the first eight of the hash, so the existing `assessment_worktree_slug_idx` stays unique and the slug stays a usable display token.

`assessment_agent_session` (`src/server/db/schema.ts:1429-1476`) gains `agent_id`, `agent_type`, and a self-referential `parent_agent_session_id`. A sub-agent shares its parent's `session_id`, so the partial unique index at `:1472-1474` is rewritten to key on `(assessment_id, provider_session_id, coalesce(agent_id, ''))` — top-level rows still dedupe on `provider_session_id` alone, and a sub-agent is disambiguated by its `agent_id`. The migration drops and recreates the old two-column index. The self-reference needs Drizzle's `AnyPgColumn` return annotation.

```ts
// assessment_worktree — real git identity and cut point
baseBranchName: text("base_branch_name"),
mergeBaseSha: text("merge_base_sha"),
headSha: text("head_sha"),
// sha256(git-common-dir | toplevel); null for workbench and zero-install harness worktrees.
gitWorktreeKey: text("git_worktree_key"),
// index:
uniqueIndex("assessment_worktree_git_key_idx")
  .on(table.assessmentId, table.gitWorktreeKey)
  .where(sql`git_worktree_key is not null`),

// assessment_agent_session — sub-agent tree
agentId: text("agent_id"),
agentType: text("agent_type"),
parentAgentSessionId: text("parent_agent_session_id").references(
  (): AnyPgColumn => assessmentAgentSession.id,
  { onDelete: "set null" },
),
// rewritten index:
uniqueIndex("assessment_agent_session_provider_session_idx")
  .on(table.assessmentId, table.providerSessionId, sql`coalesce(agent_id, '')`)
  .where(sql`provider_session_id is not null`),
```

No new `pgEnum` values are introduced — every new column is free text or a self-FK — so there is no `pgEnum`/TS-enum pair to keep in sync here. The session-event payload jsonb in `src/lib/schemas.ts` gains optional fields with no enum change: the `worktree_created` payload gains `baseBranchName`, `mergeBaseSha`, `headSha`; the `agent_session_started` payload gains `agentType` and `isSubagent`, so the recruiter timeline can mark a worktree's cut point and a sub-agent's start.

> After editing `src/server/db/schema.ts`, run `bun run db:generate` then `bun run db:migrate`. Never hand-edit `src/server/db/migrations/`.

### 3. The git-context shape and how the CLI reads it

A new schema in `src/lib/schemas.ts` (all schemas live there), with its `z.infer` type:

```ts
export const harnessGitContextSchema = z.object({
  worktreeRootPath: z.string().min(1),  // git rev-parse --show-toplevel
  worktreeKey: z.string().min(1),       // sha256(common-dir | toplevel), hashed on device
  branchName: z.string().nullable(),    // symbolic-ref --short HEAD; null when detached
  headSha: gitShaSchema,                 // rev-parse HEAD
  baseBranchName: z.string().nullable(), // origin/HEAD stripped, or repo default
  mergeBaseSha: gitShaSchema.nullable(), // merge-base HEAD <baseRef>
  isDetached: z.boolean(),
});
export type HarnessGitContext = z.infer<typeof harnessGitContextSchema>;
```

`harnessSessionInputSchema` (`src/lib/schemas.ts:3059-3069`) gains optional `agentId`, `agentType` and `gitContext`; `worktreePath` (`:3064`) stays for 01/02 back-compat and the server prefers `gitContext.worktreeRootPath` when it is present. `claudeHookBaseSchema` (`:3091-3099`) gains `agent_type: z.string().optional()` so both transports can read the sub-agent's name, and the `agent_id` comment at `:3097` ("such events are dropped upstream") is corrected to "identifies the sub-agent; recorded with a parent link (doc 07)".

A new `harness-cli/git/read-git-context.ts` runs on `SessionStart` only — git state is stable within a session, and shelling out on every `PostToolUse` would add latency to every tool call. It uses `Bun.spawn` with a ~2s per-command timeout, `cwd` set to the hook's `cwd`, and swallows every failure to `null`: `rev-parse --show-toplevel`, `rev-parse --git-common-dir` (joined and sha256'd into `worktreeKey` — the common-dir is what distinguishes a linked worktree of one clone from a separate clone), `symbolic-ref --quiet --short HEAD` (empty output means detached), `rev-parse HEAD`, `rev-parse --abbrev-ref origin/HEAD` with a `main`/`master` fallback, and `merge-base HEAD <baseRef>`. `worktreeRootPath` contains the candidate's home directory and username, so the server stores only its basename in `assessment_worktree.path` plus the opaque `git_worktree_key`; branch and base-branch strings are work product and pass through the CLI's on-device redaction (03 §5) and the edge `redactSecrets` before any write.

### 4. Threading the sub-agent identity through the spool

A sub-agent shares its parent's `session_id`, so the CLI keys its per-session state and its remap placeholder on a composite while the stored `provider_session_id` column stays the raw `session_id`. A new pure helper `src/lib/helpers/harness/to-harness-session-key.ts` returns that composite from `{ providerSessionId, agentId? }`. `harness-cli/session/session-state.ts` keys `AssessmentSessions` by it and its `SessionState` gains `agentId?`, `agentType?`, `gitContext?`. `harness-cli/spool/spool-file.ts` `SpoolLineBase` (`:25-29`) gains `sessionKey` plus `agentId?`, `agentType?`, `gitContext?`, and `isSpoolLine` validates `sessionKey`. `harness-cli/commands/hook.ts` deletes the `agent_id` drop at `:214`, computes the composite key, uses it as the state key and the mapper's placeholder (`:169-172`), calls `readGitContext` on `SessionStart`, and stamps the new fields onto the spool lines (git context only on the `SessionStart` line). `harness-cli/spool/flush-spool.ts` `toBatch` (`:42-70`) keys `sessionsById` by `line.sessionKey` and emits `{ providerSessionId, agentId, agentType, gitContext, redactedOnDevice: true }`.

### 5. Server ingest changes

A new `src/server/services/harness/ensure-harness-worktree.ts` replaces the `ensureDefaultWorktree` call for harness sessions and leaves `ensure-default-worktree.ts` untouched for the workbench. With no `gitContext` it delegates to 01's path — one default worktree, the repository default branch, `createdFromSha = baselineSha`. With a `gitContext` it derives `slug = "w-" + gitWorktreeKey.slice(0, 8)`, upserts on `(assessmentId, gitWorktreeKey)`, sets `branchName = gitContext.branchName ?? "(detached)"`, the base/merge-base/head columns, `createdFromSha = gitContext.mergeBaseSha ?? baselineSha`, and `isDefault` true only for the assessment's first worktree; it returns `{ worktree, created }` and on `created` the caller emits a `worktree_created` event carrying the lineage payload, with a deterministic `clientEventId` derived from the worktree key so a re-flush dedupes.

`ensure-harness-agent-session.ts` (`:30-116`) takes `agentId`, `agentType` and `gitContext` on its `session` input. Its advisory-lock key (`:36`) becomes `${assessmentId}:${providerSessionId}:${agentId ?? ""}` so a parent and its sub-agents serialize independently. When `agentId` is set it first recurses to ensure the parent (the same input with `agentId`/`agentType` cleared), inherits `worktreeId` from that parent — a sub-agent runs in its parent's checkout — and sets `parentAgentSessionId`, `agentId`, `agentType`, and a title from `agentType`; when `agentId` is unset it resolves the worktree through `ensureHarnessWorktree(gitContext)`. The select (`:39-48`) and the conflict arbiter (`:90-97`) add `coalesce(agent_id, '')` to match the new index. The 50-session cap (`HARNESS_MAX_SESSIONS_PER_ASSESSMENT`, `:66-72`) now counts top-level rows only (`parent_agent_session_id is null`) so sub-agents never exhaust a candidate's session budget; a new `HARNESS_MAX_SUBAGENTS_PER_SESSION = 200` in `src/lib/constants/harness.ts` caps children per parent, and overflow sub-agent rows are dropped (return `null`, batch accepted) without ever blocking the parent.

`ingest-telemetry-batch.ts` (`:59-74`, `:135-149`) keys its `providerToDbId` map by `toHarnessSessionKey(session)` and looks up the composite placeholder the CLI stamped. `ingest-claude-hook-event.ts` (`:132-140`) passes `agentId: event.agent_id` and `agentType: event.agent_type` (the http path carries no `gitContext`). `server/routes/harness.ts:125` deletes `if (event.agent_id) return c.json({}, 200)` and the comment above it is updated; the sub-agent now records with a parent link.

### 6. Statements this doc revises

- **README `Schema overview` and 01 §7 step 2** ("Exactly one per assessment … Never a worktree per working directory; the recruiter view keys on the worktree and a candidate who opens the same clone from two shells is one worktree") → **one worktree row per real git worktree, keyed on `git_worktree_key`.** The two-shells-one-clone case is preserved — identical `worktreeKey` collapses to one row — and only distinct git worktrees or clones fan out. The recruiter view still keys on the worktree row; it now renders several worktree tabs instead of one.
- **01 Key decisions** ("One worktree per assessment for pushed sessions, keyed on the first working directory seen") and **01 Rejected alternatives** ("A worktree per working directory") → the rejected alternative is now chosen, scoped to real git worktrees rather than every cwd.
- **02 Key decisions** ("Subagent events are dropped, matching the daemon") and **02 §4** ("Drops events carrying `agent_id`") → reversed; sub-agents are recorded with a parent link on both transports.
- **`src/lib/schemas.ts:3097` comment** and **03 `hook.ts:214` drop** → both revised.
- **Disclosure**: 01's V3 is shipped and is never edited. This doc adds `AssessmentDisclosureVersion.V4` (`src/lib/enums/assessments.ts`), appends a V4 entry to `ASSESSMENT_VISIBILITY_DISCLOSURES` (`src/lib/constants/assessments.ts`) whose "what we see" list adds "the git branch, base branch and worktree you worked in, and the sub-agents your agent spawned," and remaps `OwnHarness → V4` in `resolve-environment-disclosure-version.ts`. Assessments already accepted under V3 keep their stored version and their behavior; only the git-capturing CLI feature is new, so this is honest.

### 7. Recruiter view impact

This doc stores data and extends event payloads only; the presentation is a doc-06 follow-on. The session-to-worktree grouping now yields several worktree tabs, and `parent_agent_session_id` makes the session list a tree with sub-agents nested under their parent. The branch, base-branch and merge-base display, the worktree-tab labeling by real branch, and the nested sub-agent rendering all read the new columns and the `worktree_created` lineage event.

### 8. Failure and edge cases

Not a git repo, or no git binary: `readGitContext` returns `null`, the session carries no `gitContext`, the server falls back to 01's single default worktree, and nothing surfaces to the candidate's turn. Detached HEAD: `branchName` null and `isDetached` true, stored as `branch_name = "(detached)"` with the real SHA in `head_sha`. Multiple clones or `git worktree add`: distinct `worktreeKey`, distinct rows; two shells in one clone, one row. A worktree deleted mid-assessment: the row persists as history and no `worktree_deleted` is emitted, because the CLI only reads on `SessionStart` and cannot observe a later `rm`. An `agent_id` whose parent `SessionStart` was lost or arrived out of order: `ensureHarnessAgentSession` always ensures the parent before the child, so a parent row is created on demand and the tree is never orphaned. The cap interaction is covered in §5.

## Schema changes

```ts
// src/server/db/schema.ts — assessment_worktree
baseBranchName: text("base_branch_name"),
mergeBaseSha: text("merge_base_sha"),
headSha: text("head_sha"),
gitWorktreeKey: text("git_worktree_key"),
uniqueIndex("assessment_worktree_git_key_idx")
  .on(table.assessmentId, table.gitWorktreeKey)
  .where(sql`git_worktree_key is not null`),

// src/server/db/schema.ts — assessment_agent_session
agentId: text("agent_id"),
agentType: text("agent_type"),
parentAgentSessionId: text("parent_agent_session_id").references(
  (): AnyPgColumn => assessmentAgentSession.id,
  { onDelete: "set null" },
),
uniqueIndex("assessment_agent_session_provider_session_idx")
  .on(table.assessmentId, table.providerSessionId, sql`coalesce(agent_id, '')`)
  .where(sql`provider_session_id is not null`),
```

Session-event payloads in `src/lib/schemas.ts`: `worktree_created` gains optional `baseBranchName`, `mergeBaseSha`, `headSha`; `agent_session_started` gains optional `agentType`, `isSubagent`. No `pgEnum` change.

> After editing `src/server/db/schema.ts`, run `bun run db:generate` then `bun run db:migrate`. Never hand-edit `src/server/db/migrations/`.

## Files added / changed

| File | Change |
|---|---|
| `src/server/db/schema.ts` | `assessment_worktree` +4 columns +git-key index; `assessment_agent_session` +3 columns, rewritten partial unique index |
| `src/lib/enums/assessments.ts` | `AssessmentDisclosureVersion.V4` |
| `src/lib/constants/assessments.ts` | V4 disclosure entry |
| `src/lib/constants/harness.ts` | `HARNESS_MAX_SUBAGENTS_PER_SESSION = 200`, git-command timeout |
| `src/lib/helpers/assessments/resolve-environment-disclosure-version.ts` | `OwnHarness → V4` |
| `src/lib/schemas.ts` | `harnessGitContextSchema`; `harnessSessionInputSchema` +`agentId`/`agentType`/`gitContext`; `claudeHookBaseSchema` +`agent_type`, corrected `agent_id` comment; `worktree_created` and `agent_session_started` payload extensions |
| `src/lib/helpers/harness/to-harness-session-key.ts` | **new** — composite session identity |
| `src/server/services/harness/ensure-harness-worktree.ts` | **new** — real-worktree upsert with lineage |
| `src/server/services/harness/ensure-harness-agent-session.ts` | sub-agent link, composite lock/arbiter, top-level cap, worktree via the new service |
| `src/server/services/workbench/ingest-telemetry-batch.ts` | remap keyed by the composite session key |
| `src/server/services/harness/ingest-claude-hook-event.ts` | pass `agentId`/`agentType` |
| `server/routes/harness.ts` | remove the `agent_id` drop |
| `harness-cli/git/read-git-context.ts` | **new** — read-only git shell-out |
| `harness-cli/commands/hook.ts` | remove the `agent_id` drop; composite key; git context on `SessionStart` |
| `harness-cli/session/session-state.ts` | composite keying; `agentId`/`agentType`/`gitContext` on state |
| `harness-cli/spool/spool-file.ts` | `SpoolLineBase` +`sessionKey`/`agentId`/`agentType`/`gitContext` |
| `harness-cli/spool/flush-spool.ts` | `toBatch` keys by `sessionKey`, emits the new session fields |
| `tests/unit/harness/*`, `harness-cli/__tests__/*` | **new** — see Verification |

## Key decisions

- Worktree identity is `git_worktree_key` (git-common-dir plus toplevel), not cwd — it collapses a candidate's shells and fans out real worktrees.
- Sub-agents are recorded with a parent self-FK, reversing 02; a missing parent is created on demand so the tree is never orphaned.
- Git topology is CLI-only by physics; the zero-install http path keeps the single default worktree, honestly labeled.
- `createdFromSha` is the git merge-base for harness worktrees, the true cut point, instead of the server-side baseline.
- Sub-agents are excluded from the 50-session cap and bounded by a separate per-parent cap.
- A new disclosure V4 is added; V3 is never edited.

## Rejected alternatives

- Reading git server-side: impossible — the repo is not on our machine.
- Shelling out to git on every event: git state is stable within a session, so this only adds latency to every tool call.
- One worktree per cwd: a candidate's shells are not separate worktrees; key on the real git worktree instead.
- Persisting the full `git worktree list` as rows for worktrees the candidate never opened a session in: deferred to Open questions.
- A `pgEnum` for `agent_type`: the set of Claude sub-agent names is not yet stable, so free text avoids drift.

## Verification

1. `bun run check` passes, including `harness:check` and the CLI package's checks.
2. Vitest under `tests/unit/harness/` and `harness-cli/__tests__/`: `toHarnessSessionKey` distinctness for a parent versus its sub-agent; `ensureHarnessAgentSession` links a sub-agent to its parent, ensures a missing parent on demand, inherits the parent's worktree, and respects both caps; `ensureHarnessWorktree` dedupes two contexts sharing one `worktreeKey`, fans out two clones, sets `createdFromSha = mergeBaseSha`, and handles detached HEAD; the batch remap points a sub-agent's rows at the child session and the parent's worktree; `readGitContext` against a fixture repo covers branch, detached, no-git and linked-worktree; the spool round-trips the composite key and git context; `toBatch` emits one `sessions` entry per composite key.
3. Manual, with the user's running stack: in a clone, connect the CLI, run a turn that spawns a sub-agent (a `Task`/agent tool), then `git worktree add ../wt-2 -b feature` and run a second `claude` there. Confirm two `assessment_worktree` rows with real `branch_name`, `base_branch_name` and `merge_base_sha`; a sub-agent `assessment_agent_session` row with `parent_agent_session_id` set; the `worktree_created` events carrying lineage; and the V4 disclosure rendering at accept.

## Open questions

- Emit a `worktree_switched` event when a later `SessionStart` reports a different `worktreeKey` for an existing session id (a resume in a different worktree), or treat it as a new session?
- Promote `agent_type` to a `pgEnum` once the set of Claude sub-agent types stabilizes?
- Persist the full `git worktree list` as its own rows — worktrees the candidate never opened a session in — or only lazily per session as designed here?
