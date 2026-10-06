# PR 6 — Cut over

`refactor(capture): cut over to the capture layers and remove the workbench`

Part of [pr-plan](pr-plan.md). This is the hard cut that [08](08-migration.md) describes, with two scope changes decided on 2026-10-05:

- The in-attempt workbench is removed in the same PR. The follow-up stays.
- Live rule rows are dropped.

Checked against `main` @ `cbd8c0d6` (PR 5 merged).

**After this PR:**

- Every page, eval and copilot tool that reads a candidate's session reads the capture layers: L1 rows, the session record, and the record's frozen metrics.
- Own-harness hooks write L0 only.
- The old ingest services are deleted.
- The workbench is gone: its pages, its agent chat, its daemon agent and telemetry, its tables and its enums.
- The follow-up still launches the same E2B sandbox, through the same daemon, with the same terminal, file tree and final diff.
- AI collaboration settles `not_assessable` / `BeingRebuilt` until eval-chain 07 lands.
- One generated migration drops what's left.
- A purge script, run **before** that migration, deletes the rows it would otherwise trip on.

**Status: planned.**

## Decisions

| Decision | Detail |
|---|---|
| **Five checkpoints, one PR** | One branch and one merge, reviewed as five commits that each pass `bun run check`:<br>1. [readers switch](#checkpoint-1--readers-switch)<br>2. [evals, evidence and copilot](#checkpoint-2--evals-evidence-and-copilot)<br>3. [writers stop](#checkpoint-3--writers-stop)<br>4. [workbench removed](#checkpoint-4--workbench-removed)<br>5. [tables drop](#checkpoint-5--tables-drop)<br>A symbol is deleted in the checkpoint that removes its last importer. A TS mirror of a pgEnum goes in checkpoint 5, with the pgEnum. The old ingest imports most of the workbench's services and enums, so it has to go before them ([Found while auditing](#found-while-auditing)) |
| **Live rule rows are dropped** | Decided 2026-10-05. This supersedes [pr4's "Live rule rows stay"](pr4-session-record.md#decisions) and [05's open question 1](05-annotations.md#open-questions). Rule metrics are computed only when a session record is built. The projector stops writing `capture_annotation` rows, and `session_record_id` becomes `NOT NULL`. The only reader left in the gap was the Working with AI card mid-attempt. It gets live L1 counts instead ([1.1](#11-the-working-with-ai-loader)) |
| **The workbench is removed; the follow-up stays** | Decided 2026-10-05. This resolves [08's open question 1](08-migration.md#open-questions) the other way. Deleted: the in-attempt workbench, and everything only it uses. Kept: the sandbox platform (`assessment_sandbox`, launch, pause, terminate, reconcile, heartbeat), the daemon's pty, fs, git and final-diff channels, and the follow-up shell. `assessment_worktree` goes too, since the follow-up builds its one worktree in memory (`buildFollowUpWorktree`) and never stores it |
| **Lineage moves to eval-chain PR 3** | [06](06-insight-lineage.md) pins an eval's inputs to a session record. In PR 6 no eval reads the record: `code` reads files, `engineering_process` reads GitHub, and AI collaboration is paused. Lineage therefore ships with its first writer, [eval-chain PR 3](../eval-chain/pr-plan.md#pr-3--chain--incidents), which already adds `assessment_eval_run` columns. These move with it:<br>• the `assessment_eval_run.session_record_id` column and the `inputs_pinned` event kind<br>• the pinned-record `resolveEvidence` with "since corrected"<br>• the inspector's Inputs line<br>PR 6 adds no column and no enum value |
| **One loader for "how they worked"** | `loadWorkingWithAi` replaces `loadWorkbenchDisclosure`. Its kinds:<br>• `NoCapture`<br>• `PendingSubmission`: the candidate, before release<br>• `InProgress`: the business, before submission<br>• `Processing`: submitted, with no ready record yet<br>• `Available`<br>The metrics in `Available` are the newest ready record's frozen rows ([1.1](#11-the-working-with-ai-loader)) |
| **The candidate's mirror keeps metrics, coverage and prompts** | The transcript viewer and the terminal command log are deleted, with their services and actions. Both read tables this PR drops. No disclosure version promises the candidate either one (`ASSESSMENT_DISCLOSURE_*` in `constants/assessments.ts`) |
| **The purge runs before the migration** | `ops:purge-pre-capture-data` deletes the rows that would make the migration fail:<br>• live annotation rows, which would fail `NOT NULL`<br>• `workbench` environments and work-purpose sandboxes, which would fail the enum and index recreation<br>08 ran it after the migration. It's raw SQL guarded by `to_regclass`, so it runs against either schema, and a second run is a no-op |
| **Workbench assessments are deleted** | An `assessment` with `environment = 'workbench'` is deleted by the purge, cascading its repository, runs, recordings and scope. A `role_assessment` with `workbench` is switched to `own_harness`. The wizard has offered only `own_harness` since `ASSESSMENT_ENVIRONMENTS_AVAILABLE` (`constants/assessments.ts:193`), so these are old test rows |
| **Two key modules, disjoint prefixes** | `C:` moves out of `to-reasoning-evidence-key.ts` into `to-eval-evidence-key.ts`, so that module covers the GitHub keys: `C:`, `P:` and `T:`. The capture parser (`capture-evidence-key.ts`) keeps `S:`, `E:`, `D:`, `R:` and `O:`. The old `E:<session event>`, `M:` and `O:<n>.<n>` keys are deleted, so no prefix means two things. This replaces pr5's "merge the two parsers" |
| **Unrecorded counts move to the frozen metrics, at v2** | `unrecorded_prompt_count` v2 skips blocked turns. `unrecorded_edit_count` v2 counts only agent-origin landed changes, at `resolvedAt`. This matches what the recording's finalize counts today, so the Recording card reads the same number from the record that it read from the coverage stamp |
| **No new tables, columns or enum values** | The migration only drops and tightens. `code_change` and its enums have existed since PR 2, so drizzle-kit has nothing to offer as a rename. The pr-plan's "answer create at every rename prompt" no longer applies |
| **Shared pieces leave "workbench" naming where it's cheap** | Anything this PR rewrites gets a non-workbench name: the loader, its types and the shared components it feeds. The two secret derivations that harness auth and AI keys import move to `src/server/services/harness/derive-assessment-secrets.ts`. The follow-up keeps its `workbench` file and route names: renaming it touches dozens of files for no behaviour change ([Out of scope](#out-of-scope)) |

## Corrections to 05, 06, 08 and the pr-plan

Where the code, or a closer look, differs from those docs. For this build, these win.

- **Only the hook route still dual-writes.**
  - `recordSnapshotWindow` no longer exists, so the snapshot route is capture-only already.
  - `/telemetry` calls only `captureExtensionBatch`.
  - The one old write left is `ingestClaudeHookEvent` in the final `allSettled` of `POST /hooks/claude-code` (`server/routes/harness.ts:227-243`).
- **The pr-plan's copied-helper list is stale.** `classify-snapshot-window.ts`, `split-snapshot-patch.ts` and `to-snapshot-code-edits.ts` are gone. Three helpers under `src/lib/helpers/harness/` are still used by the projector, so they stay:
  - `subtract-explained-hunks.ts`
  - `is-same-edit-path.ts`
  - `to-stored-code-edit-patch.ts`

  The ones only the old mapping uses are listed in [3.2](#32-old-ingest-deleted).
- **08's "Workbench-only from the cut over" is superseded.** `assessment_session_event`, `assessment_agent_session` and `assessment_agent_message` are dropped with the workbench, not kept for it. 08's Done when line "a workbench attempt's chat still works" is replaced by "a follow-up still opens".
- **`assessment_worktree` is dropped whole.** 08 kept it minus `last_snapshot_at`. Its only writers and readers are the workbench's. The follow-up bootstrap builds its worktree without storing it (`load-daemon-bootstrap.ts:78-89`).
- **The purge runs before `db:migrate`, not after.** 08's order would fail the migration ([Migration](#migration)).
- **The purge has different steps.**
  - 08's step 3 (scopes for accepted assessments) shipped in PR 1's backfill.
  - Its step 1 (empty the workbench tables) is now handled by the drops.
  - The new steps are in [5.2](#52-the-purge-script).
- **`/me` reads L1 as well as `capture_stream`.** 08 says `capture_stream`, but `/me` returns:
  - the last completed turn, which comes from `agent_turn`;
  - recent agent file writes, which come from `agent_span` and `code_change`;
  - a `worktreeId`, which the extension stamps on its events and capture never reads.

  The response shape stays, so the extension doesn't change ([1.3](#13-harness-identity-and-activity)).
- **05's `loadScopeMetrics` has no live arm.** With live rows gone, it becomes `loadRecordMetrics({ sessionRecordId })`. Neither name is on `main`; PR 5 shipped no metric reader beyond the copilot's overview.
- **06's "record first, then live L1" resolver waits for eval-chain PR 3** ([Decisions](#decisions)). In PR 6, `resolveEvidence` resolves against the view it's given, as PR 5 built it, minus the legacy fallback.
- **`AssessmentSessionEventKind` stays, as a TS-only enum.** Its pgEnum is dropped. The editor extension's emitters, `harnessExtensionEventSchema` and `to-extension-capture-event.ts` are built on it, so it's inside the extension boundary ([4.4](#44-library-types-enums-schemas-and-constants)). `SessionEventSource` goes.
- **pr4's `WORKBENCH_PROMPT_TEXT_MAX_CHARS` rename happens here.** It becomes `CAPTURE_PROMPT_TEXT_MAX_CHARS` in `constants/capture.ts`. Its last non-workbench reader is `to-stored-prompt-text.ts`, which capture uses.
- **The SSE publish moves.** The live candidate page (PR #196) refreshes on `publishAssessmentActivitySignal({ source: Harness })`. Only `ingestClaudeHookEvent` sends that signal today (`:499`), so deleting it unannounced would freeze the page. It moves into `captureClaudeHookEvent`, for unblocked events that stored at least one row.

## Found while auditing

Three audits of `main` @ `cbd8c0d6` (workbench, evals and evidence, ingest) changed the plan in these ways:

- **The checkpoint order.** `ingest-claude-hook-event` and `ensure-harness-*` import `record-session-events`, `record-agent-transcript`, `send-activity-metrics-rollup`, `ensure-default-worktree`, `to-agent-session-status` and `AgentSessionStatus`. Deleting the workbench first leaves the old ingest uncompilable, so the writers stop in checkpoint 3 and the workbench goes in checkpoint 4.
- **`reduce-workbench-worktrees` stays, simplified.** It's the follow-up's only path to `activeWorktreeId` (`use-workbench-sandbox.ts:70-75`, `follow-up-workbench-shell.tsx:244`).
- **`bootstrap-clone.ts` stops installing the `reference-transaction` hook.** The hook only posts `branch_pushed` to the daemon's IPC socket, which is deleted. The clone throws (`:126`) once the template stops shipping the hook, and the follow-up uses the same clone.
- **`/prepare-pause` is deleted whole**: the daemon endpoint, `requestDaemonPreparePause` and its call in `pause-sandbox`. With the work-branch push gone it always returns `{ pushed: [] }`.
- **`judgedSessionCount` goes.** `countJudgedSessions` (`load-assessment-evals.ts:56-81`) reads the digest table.
- **The moment chain goes with `O:<n>.<n>`.** `EvalCitationKind.RecordingMoment` was already unreachable, and the jump button and its provider have no importers.
- **`debug-workbench-credentials.ts` stays.** It debugs the git-credentials chain, which the follow-up keeps.

## Scope

### Checkpoint 1 — Readers switch

Every reader outside the workbench and the evals moves off the old tables. The old writers still run until checkpoint 3, so `main` behaves the same at every commit.

#### 1.1 The Working with AI loader

`loadWorkingWithAi({ assessmentId, audience, status, database })` in `src/server/services/capture-query/load-working-with-ai.ts` replaces `loadWorkbenchDisclosure`. `load-assessment-dashboard.ts:99` calls it. `AssessmentDashboardBehavioral.workbench` becomes `workingWithAi: WorkingWithAi`.

The kinds (`WorkingWithAiKind` in `src/lib/enums/capture-query.ts`), resolved in order by a pure `resolveWorkingWithAi` in `src/lib/helpers/capture-query/`, which replaces `resolve-workbench-disclosure.ts`:

| Kind | When | Carries |
|---|---|---|
| `NoCapture` | No `assessment` scope, or a scope with no streams | — |
| `PendingSubmission` | Candidate audience, before release (`isReleasedToCandidate`, as today) | — |
| `InProgress` | Business audience, attempt not yet submitted | `promptCount` (non-blocked `agent_turn` rows), `lastEventAt` (max `capture_stream.last_event_at`) |
| `Processing` | Submitted, no `ready` session record yet (≈15 min) | — |
| `Available` | A `ready` record exists | `metrics`, `coverage`, `prompts`, `recordBuiltAt` |

The `Available` fields:

- **`metrics`:** `loadRecordMetrics({ sessionRecordId, database })` in `src/server/services/capture-query/load-record-metrics.ts`. It's one select of the record's `metric` rows, returning `CaptureMetricValues`, a `Partial<Record<CaptureMetricName, …>>`. A missing name means "couldn't see"; a null value means "—" ([05](05-annotations.md#seen-nothing-vs-couldnt-see)). The record is the newest `ready` one by `built_at`, the same pick `loadLatestCaptureView` makes, extracted into a `findLatestReadyRecord` both share.
- **`coverage`:**
  - `captureConfigChange` comes from the repository columns, as today (`toCaptureConfigChange`).
  - `midSessionSettingsChange` comes from the record's `config_change` spans. Today it's the first `AgentConfigChanged` event.
  - `snapshotsUnavailable` is true when the record's `sources` have a hooks stream and no snapshot stream, on V7+. Today it's the `gitWorktreeKey` probe.
  - `workbenchCommitShare` is dropped, since nothing writes workbench commits any more.
- **`prompts`:** the record's non-blocked turns, oldest first. Each has `turnKey`, `startedAt`, `text` (from `capture_body`, clipped to `CAPTURE_PROMPT_TEXT_MAX_CHARS`), `textTruncated`, `charCount`, `wordCount`, `msSincePreviousPrompt` and `msSincePreviousTurnEnd`, the same fields `WorkbenchPromptView` has, keyed by turn. Bodies are loaded only for the candidate audience and the recording markers' times. The business card reads only counts.

`WorkbenchMetricsView` becomes `CaptureMetricValues`. The metrics with no capture equivalent are dropped:

- `agentTurnCount`, which is absorbed into `prompt_count`, [05](05-annotations.md#todays-metrics)
- `worktreeCount`
- `firstActivityAt` and `lastActivityAt`

`buildWorkingHabits` and `describeWorkingStyle` read the map. A habit whose inputs are missing renders "couldn't see", never 0.

#### 1.2 The pages that read it

| File | After |
|---|---|
| `assessment-working-with-ai-section.tsx`, `assessment-detail-body.tsx`, `pick-available-workbench.ts` (→ `pick-available-working-with-ai.ts`) | `Available` renders as today, from the map. `InProgress` renders "N prompts so far · last activity <time>". `Processing` renders "Summarising the session…". `CaptureFacts` drops the commit-share line |
| `assessment-detail-body.tsx:141` (recording markers) | `workingWithAi.prompts` times |
| `candidate-person-kpi-strip.tsx` | The prompts tile reads `prompt_count`, and its detail line reads `session_count` sessions. `agentTurnCount` is gone. "Waiting for activity" becomes the `InProgress` and `Processing` copy |
| `candidate-working-summary.tsx` | Reads the map. The "Workbench signals" heading becomes "Agent signals" |
| `candidate-current-assessment.tsx:308` | `active_ms` from the map, or no caption |
| `candidate-workbench-section.tsx` (→ `candidate-working-with-ai-section.tsx`) | Metrics panel, coverage note and prompt timeline. `PendingSubmission` copy: "How you worked will be shown here after you submit." `Processing`: "Being summarised; check back in a few minutes." The transcript viewer and terminal log are removed ([4.2](#42-app-and-hooks)) |
| `workbench-metrics-panel.tsx`, `workbench-coverage-note.tsx`, `workbench-prompt-timeline.tsx` (`src/shared-components/`) | Renamed `working-with-ai-*`, reading the new types |
| `build-timed-assessment-demo-fixture.ts:268` | `workingWithAi: { kind: PendingSubmission }` |
| `list-assessment-detail-sections.ts`, `types/assessment-recordings.ts:22,254` | Read `workingWithAi`; the recording markers take `WorkingWithAiPrompt` |
| `build-assessment-tools.ts:261-284`, `compare-copilot-subjects.ts:108-111` | Read `dashboard.workingWithAi` so the build holds; the rest of their changes are [2.3](#23-copilot-and-mcp) |

`load-workbench-disclosure.ts`, `resolve-workbench-disclosure.ts` and its test are deleted here, since nothing imports them after this checkpoint.

#### 1.3 Harness identity and activity

- **`load-harness-identity.ts` (`GET /me`):**
  - `lastTurnCompletedAt` becomes the max `agent_turn.ended_at` over the scope's turns with outcome `completed`.
  - `recentAgentFileWrites` becomes the scope's agent-origin `code_change` rows resolved in the last `HARNESS_RECENT_AGENT_WRITES_WINDOW_MS`, newest first, capped at `HARNESS_RECENT_AGENT_WRITES_LIMIT`.
  - `worktreeId` becomes the scope id, which is stable per attempt.
  - `ensureDefaultWorktree` is no longer called. The `cwd` query parameter is accepted and ignored.
  - `harnessIdentitySchema` is unchanged, so the extension isn't touched.

  Both reads see L1 as of the last projection, a debounce behind the hook. The extension uses them to tag post-turn review and to suppress saves that race an agent write, and a few seconds' lag only shifts the boundary.
- **`load-harness-activity.ts` (the candidate's own-harness card):** last event times per source come from `capture_stream.last_event_at`, grouped by `source`. Today they come from session events. `toCaptureConfigChange` stays as it is.

#### 1.4 Recording counts

- `recording-features.ts`:
  - `UnrecordedPromptCount` → v2: `rows.turns` minus `outcome = blocked`.
  - `UnrecordedEditCount` → v2: landed changes with `origin = agent`, at `resolvedAt`.

  These match `finalize-assessment-recording.ts:97-125` today.
- `load-assessment-recording.ts:77-82`: `unrecordedActivity` comes from the newest ready record's two metrics (`loadRecordMetrics`). It's null when there's no record, or the record has no recording input.
- `finalize-assessment-recording.ts` stops counting. Its session-event and code-edit queries go, and so do `count-unrecorded-agent-activity.ts` and its test. The two coverage columns are left unwritten until checkpoint 5 drops them. `finalize-assessment-recording.test.ts:250` stops expecting the counts.

#### 1.5 Live rule rows dropped

- `project-capture-scope.ts`:
  - stops calling `computeCaptureFeatures`;
  - `ScopeProjection` loses `annotations`;
  - the projector transaction no longer upserts or deletes `capture_annotation`.
- `load-scope-projection-input.ts:66-93`: the current-annotations load goes.
- `diff-scope-projection.ts:82-85`: the annotation diff goes.
- `compute-capture-features.ts`: `sessionRecordId` becomes `string`, and the live-row comments go. `build-session-record.ts` is its only caller.
- The `capture_annotation` schema comment changes from "null for a live row" to "the record it was computed from".

#### 1.6 The SSE signal

`captureClaudeHookEvent` publishes `AssessmentActivitySignalSource.Harness` after an unblocked append that stored at least one event. It isn't awaited, as today. `ingestClaudeHookEvent` stops publishing.

### Checkpoint 2 — Evals, evidence and copilot

#### 2.1 AI collaboration paused

`evaluate-ai-collaboration.ts` becomes `claim` → `settle`. The settle has status `NotAssessable` and reason `AssessmentEvalSettleReason.BeingRebuilt`. `ASSESSMENT_EVAL_SETTLE_SUMMARIES` gets the line "AI collaboration is being rebuilt". `NoCapturedPrompts` loses its only user and goes. The trigger, the `if:` filter and the run row stay, so the answer board shows the line and nothing else changes in the UI.

Deleted: every digest-era file, which is eval-chain 07's [Deleted](../eval-chain/07-ai-collaboration-judge.md#deleted) list less what main already lost.

- **Services** (`src/server/services/assessment-evals/`):
  - `digest-ai-collaboration-window.ts`
  - `judge-ai-collaboration.ts`
  - `list-ai-collaboration-sessions.ts`
  - `load-ai-collaboration-inputs.ts`
  - `load-ai-collaboration-session-windows.ts`
  - `load-ai-collaboration-window.ts`
  - `read-ai-collaboration-settle-state.ts`
  - `roll-up-ai-collaboration-session.ts`
  - `store-ai-collaboration-digest.ts`
  - `helpers.ts`'s `readAiCollaborationMessages`, `readAiCollaborationSessionEvents` and `readAiCollaborationWorktreeEvents`
- **Activities** (`workers/activities/assessment-evals/`): the six `*-ai-collaboration-*` files.
- **Helpers** (`src/lib/helpers/assessment-evals/`):
  - `build-ai-collaboration-messages.ts`
  - `build-window-digest-messages.ts`
  - `list-ai-collaboration-digest-citations.ts`
  - `render-ai-collaboration-digest.ts`
  - `render-ai-collaboration-session-windows.ts`
  - `select-ai-collaboration-sessions.ts`
  - `summarize-ai-collaboration-turns.ts`
  - `verify-session-digest-citations.ts`
  - `summarize-agent-edit-retention.ts`: the projector's `apply-edit-retention.ts` already does its pool walk
  - `build-session-rollup-messages.ts`, `render-reasoning-window.ts`, `group-reasoning-chunks-into-windows.ts`, `read-reasoning-line-key.ts` and `to-reasoning-window-range.ts`, which 07's list misses
- **Shared helpers:** `src/lib/helpers/workbench/build-reasoning-slice.ts`. `compute-activity-metrics.ts` waits for checkpoint 4: `recompute-activity-metrics` still imports it.
- **Constants and types:** `AI_COLLABORATION_DIGEST_LISTS`, the nine `ASSESSMENT_EVAL_AI_*` limits, `AiCollaborationWindowDigestOutcome`, the `AiCollaboration*` input and digest types, and the four digest schemas. `AiCollaborationDigestScope` mirrors a pgEnum, so it goes in checkpoint 5. There is no separate digest prompt version: `AI_COLLABORATION_PROMPT_VERSION` is shared with the judge and stays.
- **`judgedSessionCount`:** `load-assessment-evals.ts`'s `countJudgedSessions` reads the digest table, so it goes, with the field on the run views and the "N sessions judged" scope line.
- **Kept:**
  - `AiCollaborationDimension` and the stored run's output schema, so old reports still parse;
  - `src/lib/helpers/session-record/to-stream-input-digest.ts`, which is the session record's input digest, not the AI-collaboration digest.

#### 2.2 Evidence keys

- **`to-reasoning-evidence-key.ts` is deleted**, along with `ReasoningEvidenceKind`, the `ReasoningEvidence*` types and `reasoningEvidenceRefSchema`.
- **`to-eval-evidence-key.ts`:** `EvalEvidenceKind` becomes `Commit`, `PullRequest` and `Milestone`, with a `CommitEvidenceRef`. `C:<sha>` is parsed here now. `RecordingMoment` and `O:<n>.<n>` are removed. The callers that build `C:` keys follow: `build-engineering-process-messages`, `resolve-eval-evidence-keys`, the GitHub resolver and `copilot/helpers.ts`'s `listAssessmentCommitPage`.
- **`classify-evidence-key.ts` and `verify-evidence-key-citations.ts`** need no edit: they follow the parser.
- **`EvalCitationKind`** loses `Prompt`, `Event`, `Message` and `RecordingMoment`, and their `*EvidenceResolution` types leave `AssessmentEvidenceResolution`.
- **`resolve-eval-evidence-keys.ts`:** checks `C:`, `P:` and `T:` only. The session-event and agent-message lookups go. No judge in PR 6 cites anything else.
- **`resolve-assessment-evidence.ts`** becomes `resolve-github-evidence.ts` (`resolveGithubEvidence`). It resolves `C:`, `P:` and `T:` for the eval report (`load-assessment-evals.ts`) and for `resolveEvidence`'s GitHub arm. `summarize-assessment-evidence.ts` becomes `summarize-github-evidence.ts`.
- **`resolveEvidence` (`capture-query/resolve-evidence.ts`):**
  - It takes `view: CaptureView | null`. Capture keys resolve against the view, or are `Missing` with no view. GitHub keys go to `resolveGithubEvidence`, routed by prefix (`parseEvalEvidenceKey`), so a missing capture key never reaches the GitHub resolver.
  - `ResolvedEvidenceKind.Legacy` becomes `Github`. `summarize-resolved-evidence.ts` follows.
- **Eval report UI:** the chips and snippets for `E:`, `M:` and `O:<n>.<n>` are deleted, along with "Agent transcript", "Session event" and "On screen at…". The kind arms are in `eval-evidence-chip.tsx`, `describe-citation-chip.ts`, `eval-evidence-content.tsx` and `eval-report-panel.tsx`. The moment chain goes with them: `momentAt` and `selectMoment` in `use-eval-report-url-state.ts`, the playable branch of `eval-evidence-pane.tsx`, `eval-report-recording.tsx`, and the chip context's `clockStartedAt`. So do the jump button, its provider and `use-recording-moment-jump.ts`, which have no importers on `main`.

  Capture-key chips and Watch hrefs from `watchAt` wait for the first eval that cites them, which is eval-chain PR 4.

#### 2.3 Copilot and MCP

In `build-assessment-tools.ts`:

- **Deleted tools:** `list_prompts`, `get_transcript_window` and `list_terminal_commands`.
- **`list_agent_sessions`** loses `transcriptSessions`, which came from the workbench's `listAgentSessions`. Its description, and the MCP one, stop pointing at `get_transcript_window`. Both `resolve_evidence` descriptions lose `M:`.
- **Removed fallbacks:**
  - `resolve_evidence`'s fallback when there's no record (`:607-612`);
  - `search_activity`'s fallback to `listWorkbenchPromptViews`, `listBusinessWorkbenchTerminalCommands` and `searchAssessmentActivity` (`:663-688`).

  With no ready record, both answer `unavailable`, as the other capture tools already do. `resolve_evidence` still resolves GitHub keys then.
- **`get_assessment_overview`** drops `workbenchMetrics` (`:261-284`). Its `capture` block already carries the frozen metrics.
- **Kept:** the retired `CopilotToolName` values, so stored threads still label old calls.
- **Deleted helpers:** `copilot/helpers.ts`'s `loadAssessmentTranscriptWindow`, `searchAssessmentActivity` and `searchCommitMessages`; the transcript, prompt-page and terminal-page types; `getTranscriptWindowInputSchema`; `COPILOT_TRANSCRIPT_WINDOW_MAX_ROWS` and `COPILOT_SEARCH_LIMIT_DEFAULT`.
- **MCP:** the three names leave `WorkspaceMcpToolName`, `WORKSPACE_MCP_TOOL_DESCRIPTIONS`, `WORKSPACE_MCP_CANDIDATE_TEXT_TOOLS` and `EVIDENCE_TOOL_SECTION`.
- **System prompt** (`build-copilot-messages.ts`): rule 8 becomes "(S:, E:, D:, R:, O:, C:, P:, T:)". The "M: on older attempts" goes.
- **`compare-copilot-subjects.ts:109`:** metrics come from the dashboard's `workingWithAi`, whose `Available` arm already carries the newest ready record's metrics. With none, the subject has no metrics. This and `get_assessment_overview` switch in checkpoint 1, since that's when `dashboard.workbench` is renamed.

#### 2.4 The comparison script

`scripts/ops/compare-capture-projection.ts` and `ops:compare-capture-projection` (`package.json:35`) are deleted, along with `tests/unit/capture-features/activity-metrics-parity.test.ts`. They compared L1 with the old tables, which no longer get written.

### Checkpoint 3 — Writers stop

Every reader is off the old tables after checkpoint 2, so the hook stops writing them. This goes before the workbench, because the old ingest imports most of the workbench's services and enums.

#### 3.1 Dual-write removed

`POST /hooks/claude-code` calls `captureClaudeHookEvent` only. The `ingestClaudeHookEvent` call (`harness.ts:235-242`) goes, and so do the `disclosureVersion` and `acceptedAt` fields it alone read from the route's destructure (`:169-177`).

#### 3.2 Old ingest deleted

- **Services** (`src/server/services/harness/`):
  - `ingest-claude-hook-event.ts`
  - `ensure-harness-agent-session.ts`
  - `ensure-harness-worktree.ts`
  - `record-code-edits.ts`
- **Helpers** (`src/lib/helpers/harness/`):
  - `map-claude-hook-event.ts`
  - `map-claude-edit-hook.ts`
  - `merge-code-edit.ts`
  - `redact-tool-use-detail.ts`
  - `resolve-worktree-binding.ts`
  - `to-subagent-session-patch.ts`
  - `to-code-edit-origin.ts`
  - `to-code-edit-status.ts`
- **Orphaned with them:** `WorktreeBindingKind` and its type, and the `HARNESS_CODE_EDIT_NAMESPACE`, `HARNESS_WORKTREE_SLUG_PREFIX`, `HARNESS_DETACHED_BRANCH_NAME`, `HARNESS_MAX_SESSIONS_PER_ASSESSMENT` and `HARNESS_MAX_SUBAGENTS_PER_SESSION` constants.

Kept because capture or the projector imports them:

- `should-ingest-claude-hook-event.ts`
- `to-harness-client-event-id.ts`
- `to-claude-hook-discriminator.ts`
- `to-stored-prompt-text.ts`
- `to-tool-output.ts`
- `to-capped-text.ts`
- `to-cwd-relative-path.ts`
- `is-sensitive-file-path.ts`
- `is-same-edit-path.ts`
- `subtract-explained-hunks.ts`
- `to-stored-code-edit-patch.ts`

### Checkpoint 4 — Workbench removed

The in-attempt workbench and everything only it uses. The follow-up's files under `src/app/dashboard/(workbench)/assessments/[assessmentId]/components/` and `follow-up/` stay.

#### 4.1 Server and services

- **Deleted (`src/server/services/workbench/`):**
  - `open-workbench.ts`, `load-workbench.ts`
  - `create-agent-session.ts`, `close-agent-session.ts`, `list-agent-sessions.ts`, `interrupt-orphaned-agent-sessions.ts`
  - `create-worktree.ts`, `delete-worktree.ts`, `rename-worktree.ts`, `confirm-worktree-materialized.ts`, `ensure-default-worktree.ts`
  - `find-agent-credential.ts`, `save-agent-credential.ts`, `mark-agent-credential-invalid.ts`, `revoke-agent-credential.ts`
  - `ingest-telemetry-batch.ts`, `record-session-events.ts`, `record-server-session-event.ts`, `record-agent-transcript.ts`
  - `send-activity-metrics-rollup.ts`, `recompute-activity-metrics.ts`, `upsert-activity-metrics.ts`
  - `load-agent-transcript.ts`, `load-business-agent-transcript.ts`
  - `list-business-workbench-terminal-commands.ts`, `list-candidate-workbench-terminal-commands.ts`
  - `list-workbench-prompt-views.ts` (`load-workbench-disclosure.ts` goes in checkpoint 1)
- **`helpers.ts`:**
  - These finders and views go: `findAgentSessionForCandidate`, `findWorktreeForCandidate`, `resolveUniqueWorktreeSlug`, `loadAgentTranscriptPage`, `listWorkbenchTerminalCommandPage`, `toWorkbenchWorktree`, `toAgentCredentialView`, `toAgentSessionView` and `findWorkbenchAssessmentForOrganization`.
  - `buildSandboxEnvs` loses `agentToken` and the preview origin.
  - `markSandboxRunning`, `markSandboxPaused` and `markSandboxTerminated` lose their session-event write, which already skipped follow-up boxes, and their purpose gates.
  - `findLiveSandbox` loses its `purpose` filter.
  - `requestDaemonPreparePause` goes ([4.3](#43-the-daemon)).
  - `deriveAssessmentPushSecret` and `deriveAssessmentAiKeySecret` move to `src/server/services/harness/derive-assessment-secrets.ts`. Their six importers follow: `authenticate-harness`, `mint-harness-repo-token`, `mint-harness-tokens`, `verify-harness-setup-token`, `mint-candidate-ai-key` and `authenticate-candidate-ai-key`, and so does `tests/unit/harness/harness-token.test.ts`.
- **Modified:**
  - `launch-sandbox.ts`, `load-daemon-bootstrap.ts`, `pause-idle-sandboxes.ts` and `terminate-ended-sandboxes.ts` keep only their follow-up arm. The bootstrap's work branch (`:94-151`) goes. `launch-sandbox` loses both `interruptOrphanedAgentSessions` calls; it keeps writing `purpose = 'follow_up'` until checkpoint 5 drops the column.
  - `purpose` leaves the inputs and branches of `authenticate-sandbox`, `mint-git-credentials`, `open-follow-up-workbench`, `pause-sandbox`, `terminate-sandbox`, `refresh-workbench-access`, `reconcile-stuck-sandboxes`, `capture-follow-up-final-diff`, `terminate-follow-up-sandbox`, `server/middleware/sandbox-auth.ts` and `refreshWorkbenchAccessSchema`.
  - `refresh-workbench-access` and `open-follow-up-workbench` stop returning `previewOriginTemplate`.
  - `record-daemon-heartbeat.ts` and `daemonHeartbeatSchema` drop `runningTurns`, which only the daemon's agent supervisor filled.
  - `src/server/sandbox/e2b-sandbox-provider.ts` drops `buildPortOriginTemplate` (preview only).
  - `workers/workflows/assessments/freeze-repository.ts` loses the `final-metrics-rollup` step (`:54-65`), the `load-assessment-environment` step that gated it (`:49-51`), and the `AssessmentFrozen` `terminate-sandbox` step (`:42-45`), since freeze only ever killed work boxes. `workers/activities/workbench/terminate-sandbox.ts` and `workers/activities/assessments/load-assessment-environment.ts` lose their only callers and go.
- **Routes:**
  - `server/routes/workbench-daemon.ts` keeps `/bootstrap`, `/git-credentials` and `/heartbeat`. It loses `/agent-credentials*` and `/telemetry`.
  - `server/middleware/work-sandbox-only.ts` is deleted.
  - `src/app/api/workbench/telemetry/route.ts` and `RouteName.WorkbenchTelemetry` (`enums/routes.ts:51`) are deleted.
- **Workers:**
  - `workers/{workflows,activities}/workbench/rollup-activity-metrics.ts` are deleted, and unregistered from the serve handler.
  - `assessment/activity-metrics.rollup` leaves the event catalog (`inngest-client.ts` and its schema).
  - `pause-idle-sandboxes` stays: its pause, terminate and reconcile activities all apply to follow-up boxes.
- **`scripts/dev/debug-workbench-*`** stay. `debug-workbench-credentials.ts` debugs the git-credentials chain, which the follow-up keeps.

#### 4.2 App and hooks

- **Deleted:**
  - `src/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/`, the whole route;
  - hooks `use-agent-sessions.ts`, `use-worktree-commands.ts`, `use-dwell-telemetry.ts` and `use-telemetry.ts`, with `TrackWorkbenchEvent`. The follow-up shell already feeds the shared panes a discarding `DISCARD_TELEMETRY` (`follow-up-workbench-shell.tsx:85`); it loses that provider, and `quick-open-dialog.tsx`, the one shared pane that tracks, loses its `track` call;
  - store `agent-sessions-store.ts`;
  - `src/lib/helpers/routes/build-workbench-route.ts`;
  - shared components `workbench-transcript-viewer.tsx`, `workbench-terminal-command-log.tsx`, and the agent message list and tool card that only those two use.
- **`dashboard/actions.ts`:** every work-sandbox action goes, along with the transcript and terminal-command actions. These stay:
  - `openAssessmentFollowUpWorkbench`
  - `refreshAssessmentWorkbenchAccess`
  - `mintHarnessPushToken`
  - `mintAssessmentActivityStreamToken`
- **`org/[orgSlug]/actions.ts`:** `loadBusinessAgentTranscriptPage` (`:669`) and `listWorkspaceWorkbenchTerminalCommands` (`:684`) go.
- **`assessment-work-screen.tsx`:** the "Open workbench" CTA (`:130-142`) and its `CandidateWorkbenchSection` slot (`:114`) go. The post-submission mirror renders from `assessment-progress.tsx:145`.
- **Modified:**
  - `use-workbench-sandbox.ts`, `use-workbench-socket.ts`, `use-workbench-fs.ts` and `workbench-store.ts` lose the agent-session, worktree-rail, preview and `purpose` state. The worktrees slice stays, simplified: it's the follow-up's only source of `activeWorktreeId`.
  - `workbench-bootstrap-progress.tsx` has one step list, not one per purpose.
  - The follow-up shell passes nothing for them.
- **The assessment wizard:** `src/app/org/[orgSlug]/components/assessment-environment-fields.tsx` loses the workbench option. `AssessmentEnvironment.Workbench` goes ([Schema](#schema-and-enums)).

#### 4.3 The daemon

In `sandbox-daemon/`:

- **Deleted:**
  - `agent/`, including `__tests__`, and `agent-credential/`;
  - `preview/`;
  - `telemetry/`, and the IPC socket's event route. `ipc/local-socket-server.ts` stays: the follow-up's git credential helper reaches `/git-credentials` through it;
  - `git/push-worktree-branches.ts`, and `git/git-worktree-status.ts` with `git/git-worktree-safety.ts`: the worktree status and safety feed only fed the work rail;
  - `e2b/shell-hook.sh` and `e2b/reference-transaction`;
  - `http/prepare-pause.ts`: with no branch push it has nothing to do;
  - `@anthropic-ai/claude-agent-sdk` from `package.json`, with `bun.lock` regenerated (`daemon:check` installs with `--frozen-lockfile`). The agent tests were the daemon's only tests, so `daemon:check` runs `bun test --pass-with-no-tests`.
- **Modified:**
  - `index.ts`, `ws/server.ts`, `ws/channel-router.ts`, `fs/fs-channel.ts` and `worktree/worktree-manager.ts` serve one follow-up worktree. There's no agent channel, port watcher, IPC event route or telemetry forwarder.
  - `hono-client/` loses the telemetry and credential calls.
  - `daemon-env.ts` loses `agentToken`. (It never had preview variables: those come from `build-preview-host-env`.)
  - `bootstrap/run-bootstrap.ts` loses its `mode` and `materializeWorktrees`. `git/bootstrap-clone.ts` stops installing the `reference-transaction` hook, which only posted to the deleted IPC socket; today it throws if the image lacks the hook, and the follow-up runs the same clone.
  - `e2b/build-template.ts` stops installing the agent CLI, the SDK's native package and the git hooks, and drops its SDK manifest check and `.bashrc` line.
- **The bootstrap `mode`** (`schemas.ts:3255`) is follow-up only, and the daemon's `SandboxPurpose.Work` gate (`index.ts:205`) goes.

#### 4.4 Library types, enums, schemas and constants

Each workbench-only member goes. The VS Code extension's imports are the boundary: everything it reads stays, including:

- the idle, dwell and telemetry-queue helpers;
- `WORKBENCH_DAEMON_TELEMETRY_*`, `WORKBENCH_TELEMETRY_MAX_BATCH_EVENTS`, `WORKBENCH_TELEMETRY_MAX_DURATION_MS` and `WORKBENCH_TERMINAL_COMMAND_MAX_CHARS`;
- the event schemas in `harnessExtensionEventSchema`, and `AssessmentSessionEventKind`, which they're built from. Both shrink to the extension's own kinds; `sessionEventInputSchema` is now the extension's union only;
- the telemetry queue, minus its transcript lane, which only the daemon fed.

| File | Goes |
|---|---|
| `src/lib/enums/workbench.ts` | `PreviewBindScope`, `AgentCredentialStatus`, the `Agent*FrameKind` enums, `WorktreeLifecycle`, `DaemonIpcEventKind`, `ReasoningEvidenceKind` (checkpoint 2), `SessionEventSource`; in checkpoint 5 with their pgEnums: `AgentSessionStatus`, `AgentMessageRole`, `WorktreeStatus`, `SandboxPurpose`, and the work-only `SandboxTerminationReason` members |
| `src/lib/enums/harness.ts` | `CodeEditOrigin`, `CodeEditStatus` (checkpoint 5) |
| `src/lib/constants/workbench.ts` | Preview, worktree, browser-telemetry and agent constants. `WORKBENCH_PROMPT_TEXT_MAX_CHARS` → `CAPTURE_PROMPT_TEXT_MAX_CHARS` |
| `src/lib/schemas.ts` | The workbench section's agent, worktree, preview and credential schemas (`:2921` on); `browserTelemetryBatchSchema` (`:4578`); `daemonTelemetryBatchSchema` (`:4586`) |
| `src/lib/types/workbench.ts`, `src/lib/errors/workbench.ts` | The matching types and errors |
| `src/lib/helpers/workbench/` | `build-agent-env`, `build-preview-host-env` (`build-terminal-shell-env`, which the follow-up's pty uses, loses its preview vars), `create-browser-telemetry-transport`, `to-telemetry-surface`, `describe-agent-activity`, `describe-preferred-harness`, `parse-proc-net-tcp`, `reduce-listening-ports`, `to-preview-bind-scope`, `to-preview-origin`, `reduce-workbench-preview`, `reduce-agent-sessions`, `to-agent-session-id`, `to-agent-session-tab-id` (`reduce-workbench-tabs` loses its `AgentSession` tab kind), `to-agent-session-status`, `redacting-pty-reader`, `slugify-worktree-name`, `to-pending-worktree-id`, `to-worktree-status`, `to-agent-credential-status`, `partition-session-events`, `read-push-reflog-entry`, `to-branch-push-draft`, `to-terminal-command-draft`, `compute-prompt-gaps`, `group-prompt-timing-by-session`, `to-workbench-prompt-view`, `is-telemetry-ingest-open`, `to-agent-message-id`, `to-outcome-note`, `to-system-note-view`, `to-agent-messages-from-transcript-rows`, `to-event-source-presence`, `to-session-event-source`, `to-assessment-session-event-kind`, `compute-activity-metrics`. Earlier checkpoints take `resolve-workbench-disclosure` (1), `to-reasoning-evidence-key` and `build-reasoning-slice` (2). `reduce-workbench-worktrees` stays, simplified ([4.2](#42-app-and-hooks)) |
| `src/server/db/types.ts` | Row types of the dropped tables |

Kept:

- `WORKBENCH_DAEMON_SECRET`, the root of the harness push and AI-key secrets;
- `E2B_WORKBENCH_TEMPLATE_ID` and `WORKBENCH_API_PUBLIC_URL`;
- the tunnel script and `daemon:check`;
- the CodeMirror and xterm dependencies, which the follow-up uses.

### Checkpoint 5 — Tables drop

#### 5.1 Schema

Everything in [Schema and enums](#schema-and-enums), in `src/server/db/schema.ts` only.

#### 5.2 The purge script

`scripts/ops/purge-pre-capture-data.ts`, run as `bun run ops:purge-pre-capture-data`. It's raw SQL through the shared client, not the typed schema, which by then no longer has these tables. Each step is guarded with `to_regclass('<table>') is not null` (or the column's existence), so the script runs before the migration and is a no-op after it. In order:

1. **Kill live work sandboxes.** For each `assessment_sandbox` row with `purpose = 'work'` and status `creating`, `running` or `paused`, kill the box through the E2B provider's `terminate` (a box already gone is fine). Then delete every `purpose = 'work'` row.
2. **Delete live annotation rows:** `capture_annotation where session_record_id is null`.
3. **Delete AI-collaboration runs:** `assessment_eval_run where eval = 'ai_collaboration'`, cascading `assessment_eval_run_event`. Their citations point into dropped tables.
4. **Delete workbench attempts:** `assessment where environment = 'workbench'`, cascading.
5. **Switch workbench roles:** `update role_assessment set environment = 'own_harness' where environment = 'workbench'`.
6. **Clear work-only termination reasons:** `update assessment_sandbox set termination_reason = null where termination_reason in ('assessment_frozen', 'assessment_closed')`. Follow-up rows never carry them, so this is empty unless step 1 missed a row.
7. **Print the counts** of each step.

Nothing is deleted from the tables the migration drops. Dropping them is the delete.

## Schema and enums

| Change | Detail |
|---|---|
| **Tables dropped** | `assessment_session_event`, `assessment_agent_session`, `assessment_agent_message`, `candidate_agent_credential`, `assessment_worktree`, `assessment_code_edit`, `assessment_activity_metrics`, `assessment_ai_collaboration_digest`. Every FK into them is from inside the set |
| **Columns dropped** | `assessment_recording_coverage.unrecorded_prompt_count` and `unrecorded_edit_count`; `assessment_sandbox.purpose` |
| **pgEnums dropped** | `assessment_session_event_kind`, `session_event_source`, `agent_session_status`, `agent_message_role`, `agent_credential_status`, `worktree_status`, `code_edit_origin`, `code_edit_status`, `ai_collaboration_digest_scope`, `sandbox_purpose` |
| **Enum values removed** | `assessment_environment`: `workbench`. `sandbox_termination_reason`: `assessment_frozen`, `assessment_closed` |
| **Tightened** | `capture_annotation.session_record_id` → `NOT NULL`; `capture_annotation_run_record_check` dropped (redundant); `capture_annotation_rule_unique` keeps `nullsNotDistinct` for `subject_key` and `item_key` |
| **Index** | `assessment_sandbox_live_idx` → unique on `(assessment_id)` where live. Every sandbox is a follow-up box |
| **Kept** | `agent_provider` (L0 and L1 use it); `sandbox_provider`, `workbench_sandbox_status`; every `llm_call_stage` value, since usage rows are cost history; disclosure V2; `assessment_eval_run_event` |

TS mirrors change in the same commit: `AssessmentEnvironment` (`enums/assessments.ts:117`), `SandboxTerminationReason`, and the deleted enums in [4.4](#44-library-types-enums-schemas-and-constants). `AssessmentEvalSettleReason.BeingRebuilt` is new but TS-only: settle reasons aren't a pgEnum.

## Migration

Generated from `schema.ts`; nothing in it is hand-written. Generate from a branch rebased onto the latest `main`, right before merging ([08](08-migration.md#deploying)). Expect:

- **No rename prompts.** Nothing is created, so drizzle-kit has nothing to pair a drop with.
- **Drop-and-recreate for `assessment_environment` and `sandbox_termination_reason`.** Removing a value makes drizzle-kit rename the type aside, create it fresh, cast the columns with `USING col::text::<type>`, and drop the old one. The cast fails on any row still holding a removed value. That's why the purge runs first. The `kind_environment_check` constraints on `role_assessment` and `assessment` reference the column, not the type, so they survive. Read the SQL to confirm the defaults are re-set.
- **`ALTER … SET NOT NULL`** on `capture_annotation.session_record_id`, which fails if a live row survived.
- `DROP TABLE` before `DROP TYPE`, as drizzle orders them.

Read the SQL before it's pushed. If drizzle-kit emits something other than the above, stop and say so rather than fix it locally: `db:migrate` re-checks out migrations from `main` ([migration rules](08-migration.md#deploying)).

## After merge

You run, in order:

1. `bun run db:generate` from the rebased branch, and read the SQL ([Migration](#migration)).
2. Merge the PR.
3. Stop the stack. In-flight Inngest runs for deleted functions are dropped; queued `activity-metrics.rollup` events die with the function.
4. `bun run ops:purge-pre-capture-data`, twice. It prints its counts; the second run should delete nothing. It needs the E2B key to kill live work boxes.
5. `bun run db:migrate`, then the purge once more. Against the new schema it should delete nothing and not fail.
6. Rebuild the E2B daemon template (`E2B_WORKBENCH_TEMPLATE_ID`), since the daemon lost its agent, preview and telemetry code. A follow-up box launched from the old template still works: the old daemon asks for routes that now 404 and logs it.
7. Nothing else: the editor extension, the committed settings and the hook URLs are unchanged.

## Tests

Deleted with the code they test:

| File | Why |
|---|---|
| `tests/unit/harness/ingest-claude-hook-event.test.ts`, `map-claude-hook-event.test.ts`, `map-claude-edit-hook.test.ts`, `merge-code-edit.test.ts`, `resolve-worktree-binding.test.ts`, `to-subagent-session-patch.test.ts` | Old mapping |
| `tests/unit/assessment-evals/` `build-ai-collaboration-messages`, `build-window-digest-messages`, `digest-ai-collaboration-window`, `judge-ai-collaboration`, `roll-up-ai-collaboration-session`, `select-ai-collaboration-sessions`, `summarize-ai-collaboration-turns`, `summarize-agent-edit-retention`, `verify-session-digest-citations` | Digest pipeline |
| `tests/unit/assessment-recordings/count-unrecorded-agent-activity.test.ts` | Counting moved to metrics |
| `tests/unit/capture-features/activity-metrics-parity.test.ts` | Compared with the old rollup |
| `tests/unit/workbench/*` for agent sessions, worktrees, preview, credentials, telemetry, disclosure, prompt views, reasoning keys, activity metrics | Workbench removed |
| `tests/unit/assessment-evals/` `build-session-rollup-messages`, `render-reasoning-window`, `group-reasoning-chunks-into-windows`, `read-reasoning-line-key`, `to-reasoning-window-range` | Dead with the digest pipeline |
| `tests/unit/workbench/` `compute-prompt-gaps`, `group-prompt-timing-by-session`, `to-workbench-prompt-view`, `is-telemetry-ingest-open`, `to-agent-message-id`, `to-outcome-note`, `to-system-note-view`, `to-agent-messages-from-transcript-rows`, `to-event-source-presence`, `to-session-event-source`, `to-assessment-session-event-kind`, `compute-activity-metrics` | Their helpers are deleted in [4.4](#44-library-types-enums-schemas-and-constants) |
| `sandbox-daemon/agent/__tests__/` | Daemon agent removed |

New or updated:

| File | Covers |
|---|---|
| `tests/unit/capture-query/resolve-working-with-ai.test.ts` (new) | Each kind for each audience and status; the candidate never sees `InProgress`; `Processing` between submit and a ready record; missing metric names stay missing |
| `tests/unit/capture-features/recording-features.test.ts` (new) | v2: a blocked turn in a gap isn't counted; a human or unattributed change in a gap isn't counted; an agent change counts at `resolvedAt` |
| `tests/unit/capture-projector/project-scope.test.ts`, `diff-scope-projection.test.ts`, `tests/unit/capture/project-capture-scope.test.ts`, `load-scope-projection-input.test.ts` | No annotation rows in a projection; the diff has no annotation arm |
| `tests/unit/capture-features/compute-capture-features.test.ts` | Called with a record id only |
| `tests/unit/assessment-evals/to-eval-evidence-key.test.ts` | `C:` round trip; `E:`, `M:` and `O:3.2` don't parse |
| `tests/unit/assessment-evals/verify-evidence-key-citations.test.ts`, `resolve-eval-evidence-keys.test.ts` | Removed kinds rejected; only `C:`, `P:` and `T:` resolved |
| `tests/unit/copilot/build-assessment-tools.test.ts` | The three tools are gone; `search_activity` and `resolve_evidence` say `record_not_ready` with no fallback; `resolve_evidence` still resolves a `C:` key with no record |
| `tests/unit/workspace-mcp/build-workspace-mcp-server.test.ts` | The three tools aren't listed |
| `tests/unit/capture-query/capture-evidence-key.test.ts` | Unchanged; still passes once the old `E:` parser is gone |
| `tests/unit/copilot/build-copilot-messages.test.ts` | Rule 8's keys |
| `tests/unit/workbench/workbench-daemon-telemetry-route.test.ts` | Becomes a test that `/telemetry` and `/agent-credentials*` 404. There is no `/bootstrap` purpose left to refuse |
| `tests/unit/workbench/*` kept for the follow-up: bootstrap, launch, pause, terminate, reconcile, final diff, `reduce-workbench-worktrees`, `reduce-workbench-tabs`, `build-terminal-shell-env` | Work arms and `purpose` removed from fixtures |
| `summarize-assessment-evidence.test` (→ `summarize-github-evidence`), `resolve-evidence.test`, `summarize-resolved-evidence.test`, `eval-report.test`, `to-assessment-eval-run-view.test` | `Legacy` → `Github`, prefix routing, no `judgedSessionCount`, removed citation kinds |
| `compare-copilot-subjects.test`, `build-workspace-mcp-server.test` | `workingWithAi` fixtures; a kept tool replaces `list_prompts` as the MCP fixture |
| `finalize-assessment-recording.test`, `harness-token.test` | No counts; the secrets' new module |

`loadWorkingWithAi`, `loadRecordMetrics`, `/me` and the purge are DB code, which the unit suite doesn't run against a database. The [dev-stack checks](#done-when) cover them.

## Done when

- `bun run check` passes after each checkpoint.
- `grep` over `src/`, `server/`, `workers/`, `scripts/`, `sandbox-daemon/` and `tests/` finds none of these:
  - `assessmentSessionEvent`, `assessmentAgentSession`, `assessmentAgentMessage`, `assessmentWorktree`, `assessmentCodeEdit`, `assessmentActivityMetrics`, `assessmentAiCollaborationDigest`, `candidateAgentCredential`
  - `ingestClaudeHookEvent`, `SandboxPurpose`, `AssessmentEnvironment.Workbench`, `ReasoningEvidenceKind`, `claude-agent-sdk`
  - `sessionRecordId: null` in the projector

  `AssessmentSessionEventKind` is allowed: it's the extension's TS-only vocabulary now.
- The purge, run twice before the migration, deletes nothing the second time. Run after it, it deletes nothing and doesn't fail.
- On the dev stack (you run it), on a fresh own-harness attempt with committed settings:
  - Mid-attempt, the org detail page shows `InProgress` with a prompt count that rises after a prompt. The candidate page's own-harness card updates live, with no reload.
  - The extension's `/me` returns the scope id as `worktreeId`, and the last completed turn after a prompt.
  - After submitting, the detail page shows `Processing`, then `Available` with the record's metrics. A metric the attempt couldn't see (no extension) reads "couldn't see".
  - The candidate's "How you worked" shows metrics, the coverage note and the prompt timeline.
  - The person page's KPI strip and working summary show the same numbers as the detail page.
  - On a timed recorded attempt, the Recording card's unrecorded counts match what the record's metrics say. A prompt blocked while unrecorded isn't counted.
  - AI collaboration settles "AI collaboration is being rebuilt". `code` and `engineering_process` complete as before, and their chips resolve.
  - In the copilot, `list_prompts`, `get_transcript_window` and `list_terminal_commands` are gone. An old thread still renders their past calls. `search_activity` before the record is ready says so.
- A follow-up opens on a submitted attempt with a fresh template: terminal, file tree, final diff, pause on idle, terminate on close.
- `/dashboard/assessments/<id>/workbench` 404s. The assessment wizard offers no workbench option.

## Docs updated with this PR

- [pr-plan](pr-plan.md):
  - the PR 6 row and section link this doc, with the migration column "Generated; purge first";
  - the Before you start bullet "The workbench is untouched" is closed by this PR;
  - the copied-helper list is corrected;
  - new decisions rows for live rows, the workbench and lineage.
- [08](08-migration.md):
  - "Workbench-only from the cut over" becomes "Removed with the workbench";
  - open question 1 is resolved;
  - the purge moves before `db:migrate` with its new steps;
  - the lineage line is struck;
  - the stale Readers rows are marked.
- [05](05-annotations.md): open question 1 resolved (live rows dropped); How they run loses the live arm; Reading annotations names `loadRecordMetrics`.
- [06](06-insight-lineage.md): ships with eval-chain PR 3.
- [pr4](pr4-session-record.md): the "Live rule rows stay" decision is marked superseded.
- [pr5](pr5-query-api.md): status merged (#197); the Out of scope list points here and drops "merge the parsers".
- [README](README.md): the Where today's tables go rows for the three workbench tables, `assessment_sandbox` and `assessment_worktree`; the decision row and open question 3.
- [eval-chain pr-plan](../eval-chain/pr-plan.md):
  - PR 3 adds the lineage column and event, and its AI-collaboration steps replace the `BeingRebuilt` settle rather than precede the digest steps;
  - PR 4's Deleted list and digest-table drop already happened here.
- `CLAUDE.md`: "Workbench deprioritised" becomes "Workbench removed": only the follow-up sandbox remains, and new plans must not reintroduce in-attempt sandboxes. `AGENTS.md` is a symlink to it.

## Out of scope

- **Eval-chain PR 3:** [06](06-insight-lineage.md) lineage (`session_record_id`, `inputs_pinned`), resolving citations against the pinned record, and the inspector's Inputs line.
- **Eval-chain PR 4:** capture-key chips on the eval report, and Watch hrefs from `watchAt`.
- Renaming the follow-up's `workbench` files, routes, hooks, store and env vars. That's mechanical and touches dozens of files; do it on its own if it's ever wanted.
- Follow-up capture. A follow-up scope still gets no streams ([01](01-scope-and-streams.md)).
- Removing `local` from `assessment_environment`.
- Removing the historical `workbench_*` values of `llm_call_stage`.
- Copilot answers about an attempt in progress ([pr5](pr5-query-api.md#decisions)).
