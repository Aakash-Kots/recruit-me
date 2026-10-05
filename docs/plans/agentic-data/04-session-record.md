# 04 — Session record on L1 (L2)

Part of [README](README.md). Reads L1 ([03](03-canonical-model.md)) and the scope ([01](01-scope-and-streams.md)). Read by the frozen rule features and model labels ([05](05-annotations.md)) and every L4 consumer ([06](06-insight-lineage.md)).

The session record from [eval-chain 10](../eval-chain/10-session-record.md) keeps its purpose: one frozen, LLM-free timeline per submitted head, built once telemetry has settled, read by every behavioural analysis so a re-run reproduces. What changes is where it comes from. Eval-chain 10 builds it by normalising the raw tables itself. Here **the record is a frozen copy of the scope's L1 rows**. Every normalisation rule it carried (turns, permission pairing, verify commands, retention) moves into the projector ([03](03-canonical-model.md#normalisation-rules)), and the builder only selects, freezes and stores.

This doc replaces eval-chain PR 3a ([pr-plan](../eval-chain/pr-plan.md)) as written. 3a's branch (`aakasheval-chain-pr3-plan`, uncommitted) is parked; [What happens to PR 3a](#what-happens-to-pr-3a) says which parts carry over.

## Why freeze at all

L1 is already deterministic and rebuildable. A consumer could read it live. It doesn't, because L1 changes under it:

- a projector version bump replays every scope and rewrites rows in place ([03](03-canonical-model.md#versioning-and-replay));
- an external input can land late (a recording stamp, a commit sync).

An eval that read live L1 on Monday and is re-run on Friday could see different turns. The record pins what an analysis read. L4 cites it by id ([06](06-insight-lineage.md)), and a disputed score can be traced to the exact rows.

## Contents

`SessionRecord` in `src/lib/types/session-record.ts`. Its item types are **the L1 row types** from `src/lib/types/capture.ts`, so the record and live L1 share one vocabulary and one set of feature functions ([05](05-annotations.md#how-they-run)). The row parts together are `CaptureRowSet`, which the query API reads from either source ([07](07-query-api.md#one-implementation-two-sources)).

| Part | Holds | From |
|---|---|---|
| `meta` | Scope id, assessment id, head, environment, kind (code or simulation), format (timed or take-home), started, due and submitted times, cutoff, disclosure version, `SESSION_RECORD_VERSION`, `CAPTURE_PROJECTOR_VERSION`, `T:` milestones | `capture_scope`, `assessment` |
| `sources` | One entry per stream: source, provider, provider session id, capabilities, `eventCount` and `projectedEventCount` at freeze, and the stream's [input digest](#input-digests). Plus the projected and live counts of each external input | `capture_stream`, `capture_scope` ([03](03-canonical-model.md#watermark-for-external-inputs)) |
| `agentSessions` | `AgentSessionRow[]` | `agent_session` |
| `turns` | `AgentTurnRow[]` | `agent_turn` |
| `spans` | `AgentSpanRow[]`: tool calls, permissions, sub-agent launches, tasks, compactions, intermediate replies, API errors | `agent_span` |
| `codeChanges` | `CodeChangeRow[]` with per-change retention | `code_change` |
| `humanActions` | `HumanActionRow[]` | `human_action` |
| `commits` | `CommitRow[]` | `commit` |
| `mediaCoverage` | `MediaCoverageRow[]`: covered spans and gaps with reasons | `media_coverage` |
| `recording` | Whether recording was required, whether the coverage stamp was written, and the takes (status, start, end, end reason) | The recording external input ([02](02-raw-capture.md#external-inputs)) |

Every row keeps its id, which is its evidence key without the prefix ([03](03-canonical-model.md#deterministic-ids)). Rows are flat and ordered by `started_at`, then id. Nothing is nested: a turn's tool calls are the spans with its `turn_id`.

**Changes from eval-chain 10's shape:**

| Eval-chain 10 / PR 3a | Here |
|---|---|
| `turns[]` with nested `toolCalls`, `verifyCommands`, `readPaths`, landed and rejected edit keys, line totals | Flat `turns`, `spans`, `codeChanges`. Verify commands are the spans with a `verification_category`. `indexSessionRecord` ([Reading it](#reading-it)) groups them by turn |
| `edits[]` from `assessment_code_edit`, keyed `D:<random ledger id>` | `codeChanges`, keyed `D:<deterministic id>` |
| `permissionDecisions[]`, paired by the builder | `permission` spans, paired by the projector, with the gated tool call as `parent_span_id` |
| `tasks[]` | `task` spans |
| `M:` keys on tool calls, plans and final text | Gone. Tool calls are `E:` spans; plan and final reply are columns on the turn |
| `recording.coveredSpans`, `gaps`, `coverageRatio`, unrecorded prompt and edit counts | `mediaCoverage` rows; the ratio and counts are frozen metrics ([below](#derived-values)) |
| `derived` | Gone ([below](#derived-values)) |
| `SESSION_RECORD_MAX_TEXT_CHARS`, `SESSION_RECORD_OUTPUT_TAIL_CHARS` | Gone. Text is capped once, where it enters ([Size](#size)) |

### Derived values

Eval-chain 10's `derived` held facts more than one consumer needs. Each goes to whichever layer already owns that kind of fact:

| `derived` field | Goes to |
|---|---|
| `retention` (kept, rewritten, reverted, unknown lines) | Per change on `code_change` (L1). Totals become frozen metrics `agent_lines_kept`, `agent_lines_rewritten`, `agent_lines_reverted`, `agent_lines_unknown` ([05](05-annotations.md#todays-metrics)) |
| `recording.coverageRatio`, `unrecordedPromptCount`, `unrecordedEditCount` | Frozen metrics `recording_coverage_ratio`, `unrecorded_prompt_count`, `unrecorded_edit_count`. They need a scope that records; a scope that doesn't writes no row ("couldn't see"), not 0 |
| `firstLandedEditKey`, `firstVerifyCommandKey` | `indexSessionRecord`: the first landed agent `code_change` and the first span with a `verification_category` in the ordered rows |
| `activeSpans` | `indexSessionRecord`: the scope's time split at idle gaps of `CAPTURE_IDLE_GAP_MS` (5 min, renamed from `SESSION_RECORD_IDLE_GAP_MS`) between any two L1 rows. Also split at `human_action` `idle` spans when an editor stream exists |

Metrics go to L3 because the UI, the copilot and analytics read them across candidates. The `indexSessionRecord` values are pure functions of the frozen rows, so they reproduce without being stored. A change to how they're computed is a consumer change, versioned by that consumer's prompt version.

The seven new metric names are added to `CaptureMetricName` by this doc, with their feature functions in `src/lib/helpers/capture-features/`.

### Size

The record caps nothing itself, and inlines no large text. It copies L1 rows, which hold `*_sha256` refs into [`capture_body`](02-raw-capture.md#capture_body), so its size grows with row count, not text. A consumer that needs a prompt, reply, plan or patch reads it by `(scope_id, sha256)`. Bodies live as long as the scope, as the record does, and a body never changes, so a frozen ref always resolves to the text it named. Text is capped where it enters:

- at ingest: prompt text by `toStoredPromptText` (`WORKBENCH_PROMPT_TEXT_MAX_CHARS`, renamed `CAPTURE_PROMPT_TEXT_MAX_CHARS`), tool input summaries by `redact-tool-use-detail.ts` ([02](02-raw-capture.md#what-a-payload-keeps));
- at projection: final reply, plan text and verification output tails, by caps in `src/lib/constants/capture.ts`, with a `*_truncated` flag beside each ([03](03-canonical-model.md#agent_turn)).

So the record is L1 verbatim, and a quote checked against a body the record names is also a quote checked against L1. A typical record is far under eval-chain 10's megabyte estimate, since patches and messages stay in `capture_body`.

### Out of scope

- **Follow-up scopes.** The table is keyed by scope, so a follow-up could get a record, but nothing reads one in this cut. The follow-up answer board reads its own rows, as today.
- **Simulation call rows.** A simulation attempt's record has no call turns until a `call_turn` L1 table exists ([03](03-canonical-model.md#not-in-this-cut)).
- **Line attribution.** Per code issue, needing Code's output; it stays in [eval-chain 05](../eval-chain/05-incidents.md) and reads `codeChanges`.

## Storage

`session_record`, replacing eval-chain 10's `assessment_session_record`:

| Column | Type | Notes |
|---|---|---|
| `id` | text pk | Random. A record is built once, never replayed |
| `scope_id` | fk → `capture_scope`, cascade | |
| `head_sha` | text | The submitted head |
| `version` | integer | `SESSION_RECORD_VERSION`: the record's shape |
| `projector_version` | integer | `CAPTURE_PROJECTOR_VERSION` of the L1 rows it froze |
| `status` | `session_record_status` pgEnum + TS enum `SessionRecordStatus` | `building`, `ready`, `failed` (3a's values) |
| `cutoff_at` | timestamp | When ingest closed for the scope ([Cutoff](#cutoff)) |
| `record` | jsonb `SessionRecord`, nullable | Set when `ready` |
| `part_counts` | jsonb `SessionRecordPartCounts`, nullable | Item counts per part, for the strip on the detail page without loading the record (3a) |
| `byte_size` | integer, nullable | |
| `built_at` | timestamp, nullable | |
| `created_at` | timestamp | |

- **Unique** on `(scope_id, head_sha, version, projector_version)`.
- **jsonb, not Storage**, for eval-chain 10's reason: it dies with the scope by cascade.
- **Frozen.** A `ready` row is never rewritten.

**Why the key includes the projector version.** A projector bump is a fix to what L1 says happened (a pairing bug, a verify pattern). Evals run after the bump should read the fixed rows. With `projector_version` in the key, the next consumer to invoke the build for an old scope gets a new record over the replayed L1, and the old record stays for anything that cited it. Re-running an eval at unchanged versions still reproduces. See [Open questions](#open-questions) for the alternative.

## Building it

### Cutoff

The record is built after **ingest closes** for the scope: `scope.ended_at + CAPTURE_LATE_GRACE_MS` ([01](01-scope-and-streams.md#after-the-scope-ends)), by the same rule `isCaptureIngestOpen` enforces. 3a's `resolveSessionRecordCutoff` already computes this from `submitted_at` and `closed_at`. It's replaced by `resolveCaptureIngestCloseAt(scope)` in `src/lib/helpers/capture/`, which `isCaptureIngestOpen` also uses, so the two can't drift.

3a filtered rows by `received_at <= cutoff_at`. That filter goes. After the close, no events can be accepted, so the [watermark](#freezing) says exactly what the record covers.

### The function

`session-record-build` in `workers/workflows/session-record/build.ts`, 3a's function with the steps changed:

- **Triggers:** `assessment/evals.requested`, and `step.invoke` from consumers. Input stays `{ assessmentId, headSha }`; the first step resolves the scope by `assessment_id`.
- **Concurrency:** keyed by `assessmentId`, limit 1, queued (3a).
- **Steps:**
  1. **`read-or-claim`.** Resolve the scope. If a `ready` row exists for `(scope, head, SESSION_RECORD_VERSION, CAPTURE_PROJECTOR_VERSION)`, return its id. Otherwise insert or reuse a `building` row, reopening a `failed` one (3a's `claimSessionRecord`).
  2. **`await-ingest-close`.** `sleepUntil` the cutoff. A record built after it skips straight on.
  3. **`await-recording`.** If the scope records, wait for the coverage stamp (3a's `awaitRecordingEvalStamp`). On timeout, carry on: the record says the recording isn't finalized.
  4. **`project`.** `step.invoke` `project-capture-scope` with `{ scopeId }`. It queues behind any running projection, then projects everything committed, at the current projector version.
  5. **`build`.** [Freeze](#freezing), store, then write the frozen rule features ([05](05-annotations.md#how-they-run)) in the same transaction.
  6. **`announce`.** Send one `capture/annotation.requested` `{ sessionRecordId, kind }` per eager kind, which starts the eager model labels ([05](05-annotations.md#how-a-labelling-run-works)): `prompt_intent`, and from PR 4b `recording_observation` ([11](11-recording-observations.md#trigger)). The build doesn't wait for them.
- **Failure:** `onFailure` sets `failed`. Consumers settle as `failed` with "Couldn't assemble the session". A re-run re-invokes the build, which reopens the row (3a).

### Freezing

The `build` step:

1. Loads, in **one repeatable-read transaction**, the scope's rows from every L1 table, each stream's `event_count` and `projected_event_count`, and the scope's external-input watermarks with their live counts.
2. Builds the record with the pure `freezeSessionRecord({ scope, assessment, streams, rows, recording })`: sort, copy, fill `meta` and `sources`. No rule runs here.
3. Writes `record`, `part_counts`, `byte_size`, `built_at` and `ready`, guarded on the row not already being `ready` (3a), and inserts the frozen metric rows with `session_record_id` set.

`sources` records, per stream, `eventCount` and `projectedEventCount` as loaded. They're equal unless an ingest request that started before the close committed after step 4 read. The record is then exact about the gap ("812 of 815 events on this stream"); the build logs it and doesn't wait. The same holds for an external input that landed after the projection: its projected and live counts are both in `sources`.

### Input digests

Each `sources` entry carries `inputDigest`: sha256 over the stream's event ids in `ingest_ordinal` order, up to `projectedEventCount`, each followed by its `body_refs` hashes and, for a snapshot window, its manifest's file shas. Ordinals are gapless and positional ([02](02-raw-capture.md#ingest)), so the digest pins exactly what the projection read. A re-projection at the same projector version over the same digests must produce the same rows; when an eval re-run disagrees with its first run, comparing digests says at once whether the input moved or the consumer did. The digest is computed in `freezeSessionRecord` from the loaded events, not stored on L0 or L1.

The record never crosses an Inngest step. The build returns `{ sessionRecordId }` only.

## Reading it

- `loadSessionRecord({ sessionRecordId })` in `src/server/services/session-record/`: the parsed record. Consumers call it inside the step that needs it.
- `loadSessionRecordSummary({ assessmentId })`: the newest `ready` row's id, versions, `part_counts` and `built_at`, for the detail page strip (3a).
- `indexSessionRecord(record)` in `src/lib/helpers/session-record/`: pure lookup maps every consumer needs — rows by key, spans (and the checks among them) and changes by turn, sub-agent sessions by parent — plus the [derived values](#derived-values). It adds no facts; it saves each consumer building the same maps.

**Consumers** invoke the build with `{ assessmentId, headSha }` and get the record id back, as in 3a. Already built returns at once; still building queues. They store the id as lineage ([06](06-insight-lineage.md)).

## What happens to PR 3a

3a's branch (`aakasheval-chain-pr3-plan` in the `brasilia-v2` worktree) is uncommitted and builds the record from today's tables. It isn't merged. Its pieces are folded into the [cut over](08-migration.md#building-it):

| 3a piece | Fate |
|---|---|
| `build-session-record.ts`, `load-session-record-rows.ts`, the row types in `session-record.ts` | Rewritten as `freezeSessionRecord` over L1 rows |
| `list-session-turns.ts` | Moves into `capture-projector/project-turns.ts` ([03](03-canonical-model.md#turns)) |
| `pair-permission-requests.ts` | Moves into `capture-projector/pair-permissions.ts`, with the earliest-unpaired fix ([03](03-canonical-model.md#permission-pairing)) |
| `walk-edit-line-pools.ts` | Moves into `capture-projector/` for retention ([03](03-canonical-model.md#edit-retention)). Eval-chain 05's line attribution imports it from there |
| `list-active-spans.ts` | Folded into `indexSessionRecord` |
| `resolve-session-record-cutoff.ts` | Replaced by `resolveCaptureIngestCloseAt` |
| `count-session-record-parts.ts`, `to-session-record-status.ts` | Kept, over the new parts |
| `claim-`, `fail-`, `store-`, `load-session-record*.ts` | Kept, scope-keyed |
| `workers/workflows/session-record/build.ts` | Kept, with the `project` step added and the cutoff renamed |
| `SessionRecordPermissionOutcome`, `SessionRecordHumanActivityKind` (TS-only enums) | Deleted. `agent_span_outcome` and `human_action_kind` replace them |
| `VERIFY_COMMAND_PATTERN` in `eval-chain.ts` | Moves to `src/lib/constants/capture.ts` with the per-segment match ([03](03-canonical-model.md#verification)) |
| `D:` key plumbing (enum, key helpers, resolver, chip, `code-patch-view.tsx`) | Kept. The resolver reads `code_change` and its patch body from `capture_body` |
| `session-record-strip.tsx` | Kept |
| `evaluate-ai-collaboration.ts` invoking the build; deleting `read-ai-collaboration-settle-state.ts` | The invoke waits for eval-chain PR 3, since AI collaboration is [paused](08-migration.md#ai-collaboration-paused-until-eval-chain-07); the build runs from `assessment/evals.requested`. The settle-state delete goes with the digest pipeline |

## Eval-chain docs to update

Each update lands with the PR that implements the doc it changes, not in one sweep.

| Doc | Change |
|---|---|
| [10](../eval-chain/10-session-record.md) | Contents, storage and building point here. Normalisation points to [03](03-canonical-model.md#normalisation-rules). Annotations point to [05](05-annotations.md) (`assessment_session_annotation` is replaced). Evidence keys: `M:` gone, `D:` deterministic, `S:`, `R:` added; a check is cited by its span's `E:` key |
| [03](../eval-chain/03-chain-orchestration.md) | The late-telemetry wait is the record's `await-ingest-close`, keyed off `CAPTURE_LATE_GRACE_MS` |
| [05](../eval-chain/05-incidents.md) | Reads `turns`, `spans` (checks by `verification_category`), `codeChanges` and the frozen retention metrics. `assessment_eval_incident.agent_session_id` → `agent_session_key`; `code_edit_ids` → `code_change_keys`; `prompt_ordinal` → `turn_key` (ordinals aren't keys). All are evidence keys as text, not foreign keys ([06](06-insight-lineage.md#citations-resolve-against-the-record)). The pool walk is imported from `capture-projector/` |
| [06](../eval-chain/06-targeted-recording-check.md) | Covered spans and gaps come from `mediaCoverage`; windows are bounded by turn times as before. Its "Dropped: fixed windows across the whole session" note points at [11](11-recording-observations.md): neutral whole-session observation returns at L3, the incident check stays L4 |
| [07](../eval-chain/07-ai-collaboration-judge.md) | Coverage and missing-input lines read `sources` capabilities and the frozen recording metrics, not disclosure-version branches |
| [08](../eval-chain/08-incident-report-ui.md) | Chips for `E:` spans (checks included), `D:`; no `M:` chip |
| [11](../eval-chain/11-approach.md) | **Done 2026-10-04** (rewritten against L1): `assessment_approach.session_record_id` → fk to `session_record`. Phases read `indexSessionRecord`'s active spans merged with recording observations ([11](11-recording-observations.md)). `prompt_intent` and `recording_observation` via `capture-annotation-label` ([05](05-annotations.md#effects-on-eval-chain)) |
| [pr-plan](../eval-chain/pr-plan.md) | PR 3a is folded into the agentic-data cut over ([08](08-migration.md#building-it)); PR 3 onward build on it |

## Files

| File | Change |
|---|---|
| `src/server/db/schema.ts` | `session_record` (scope-keyed, `projector_version`); `session_record_status` pgEnum (3a) |
| `src/lib/enums/session-record.ts` | `SessionRecordStatus` |
| `src/lib/types/session-record.ts` | `SessionRecord` over L1 row types; `SessionRecordSources`; `SessionRecordIndex` |
| `src/lib/constants/session-record.ts` | `SESSION_RECORD_VERSION`, `SESSION_RECORD_INVOKE_TIMEOUT`, `SESSION_RECORD_BUILD_RETRIES` (from 3a's `eval-chain.ts`) |
| `src/lib/constants/capture.ts` | `CAPTURE_IDLE_GAP_MS`, `CAPTURE_PROMPT_TEXT_MAX_CHARS` |
| `src/lib/helpers/capture/resolve-capture-ingest-close-at.ts` | **new**; `isCaptureIngestOpen` uses it |
| `src/lib/helpers/session-record/freeze-session-record.ts`, `index-session-record.ts`, `count-session-record-parts.ts`, `to-session-record-status.ts` | **new** / from 3a |
| `src/lib/helpers/capture-features/*` | The seven [new metrics](#derived-values) |
| `src/server/services/session-record/*` | Claim, fail, store, load, load summary; `load-session-record-inputs.ts` replaces `load-session-record-rows.ts` |
| `workers/workflows/session-record/build.ts`, `workers/activities/session-record/*` | From 3a, with the `project` step |
| `workers/workflows/assessment-evals/evaluate-ai-collaboration.ts` | Invokes the build (3a) |
| `tests/unit/session-record/*` | See Done when |

## Done when

- `freezeSessionRecord` over a fixture scope's L1 rows equals a hand-written record, and contains every row of every L1 table for the scope, unchanged.
- A real dev assessment builds one `ready` row. Re-running AI collaboration reads the same row and builds nothing.
- Two consumers invoking the build at once produce one row.
- Bumping `SESSION_RECORD_VERSION` or `CAPTURE_PROJECTOR_VERSION` builds a second row on the next invoke and leaves the first.
- A record built while a stream's `projected_event_count` trails `event_count` records both counts in `sources`.
- Two builds over the same events give the same `inputDigest` per stream; a late event past the watermark leaves it unchanged; a redelivered event changes nothing.
- Building a record writes frozen metric rows, including the seven new ones; a scope without recording has no recording metric rows.
- The `project` step runs even when the debounced projection is pending: the build's L1 load sees every event committed before the close. Check whether `step.invoke` of a debounced function waits out the debounce; if it does, `project` calls the projection service directly under the same per-scope concurrency key.
- `D:` keys resolve against `code_change`, with the patch read from `capture_body`, and render as patch chips.

## Open questions

1. **Projector version in the key.** The alternative is to keep the key at `(scope, head, version)` and treat records as fixed forever: a projector fix then only reaches new submissions, unless someone bumps `SESSION_RECORD_VERSION` by hand. Recommendation: keep it in the key. A pairing or verify-pattern fix is exactly what an eval re-run should see, and old records stay for lineage.
2. **Shorter settle.** Carried from eval-chain 10: end the wait early once every agent session has a `SessionEnd` and nothing has arrived for a quiet period. The capture CLI's flush timing was the blocker. If the CLI is retired ([01](01-scope-and-streams.md#open-questions)), what's left to check is the transcript upload's lag ([10](10-claude-code-transcript.md#client-transcript-mode)).
