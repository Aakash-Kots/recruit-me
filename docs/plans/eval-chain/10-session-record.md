# 10 — Session record

Part of [README](README.md). Read by [05](05-incidents.md)–[07](07-ai-collaboration-judge.md) and [11](11-approach.md). Built in PR 3a ([pr-plan](pr-plan.md)).

The **session record** is one normalised, frozen timeline of everything captured during an attempt. It's built **once per submitted head**, with **no LLM**. Every analysis of how the candidate worked reads it, instead of loading telemetry its own way.

## Why

Today each analysis has its own loader and its own idea of a "turn":

- `load-ai-collaboration-inputs.ts` and its window loaders;
- `summarize-ai-collaboration-turns.ts`;
- `summarize-agent-edit-retention.ts`;
- the observed-workflow loaders.

They read the same tables at different moments, so two analyses of one submission can see different data. Telemetry keeps arriving after submit.

The session record fixes three things:

- **One input.** Every consumer reads the same frozen snapshot, so a re-run reproduces and two analyses can't disagree about what happened.
- **One vocabulary.** A turn, a verify command, a landed edit and a permission decision are each defined once. A finder in [05](05-incidents.md) and a phase in [11](11-approach.md) mean the same thing by them.
- **Shared keys.** Every item carries an evidence key, so analyses can cite and link to each other. "This decision in Approach" and "incident X3" can point at the same `D:` edit.

## What it isn't

- **Not an LLM summary.** No model reads the session to build it. A summary primed for every consumer is lossy in ways nobody can predict, and it would bring back the digest problem [07](07-ai-collaboration-judge.md) deletes. Consumers get raw material and decide for themselves what matters.
- **Not a replacement for the code review.** Code reads the repository at the submitted head, not telemetry, so it doesn't wait for the record. Engineering process reads commits, pull requests and checks from GitHub, and doesn't either.

## Contents

`SessionRecord` in `src/lib/types/session-record.ts`. Every item carries its evidence key.

| Part | Holds | Keys |
|---|---|---|
| `meta` | Assessment id, head, environment, format (timed or take-home), started, due and submitted times, cutoff, disclosure version, `SESSION_RECORD_VERSION` | `T:` milestones |
| `sources` | Which capture sources produced anything: harness hooks, editor extension, working-tree snapshots (V7+), recording. Lets every consumer say what it couldn't see | — |
| `agentSessions` | Top-level sessions and sub-agents (the parent tree), model, effort, permission mode | — |
| `turns` | One per user prompt, with: the prompt text, the permission mode at the time (plan or not), start and end, outcome (completed, interrupted, error), tool calls, landed and rejected edit keys, lines and files changed, paths the agent read (`Read`, `Grep`, `Glob` targets), verify commands with pass/fail and an output tail, sub-agents launched, the plan text if the turn exited plan mode (`ExitPlanMode` input), and the final assistant text | `E:` for the prompt event, `M:` for transcript entries |
| `edits` | Every ledger row (`assessment_code_edit`): origin, status, path, prompt, time, lines, patch, proposed patch, truncation flag, and the paired permission decision | `D:<editId>` (new) |
| `tasks` | `TaskCreated` / `TaskCompleted`, in order, with their text | `E:` |
| `humanActivity` | Candidate-side events: files opened and saved, diff files viewed, diff dwell, terminal commands, idle spans | `E:` |
| `commits` | Counted candidate commits: message, time, size, `afterDeadline` | `C:` |
| `recording` | Takes, covered spans by wall clock, gaps with reasons, unrecorded prompt and edit counts ([02](02-mandatory-recording.md)) | — |
| `derived` | Cheap facts more than one consumer needs: first landed edit, first verify command, active spans (split at idle gaps of `SESSION_RECORD_IDLE_GAP_MS`, default 5 min), edit retention (kept, rewritten and reverted lines) | — |

**Normalisation done once, here:**

- **Pairing permission requests with edits.** This is the logic from the deleted `build-decision-points.ts`. [05](05-incidents.md)'s "rejected at the prompt" reads the pairing instead of redoing it.
- **Verify commands.** These are identified by `VERIFY_COMMAND_PATTERN` (moving to `src/lib/constants/eval-chain.ts`, per [05](05-incidents.md)), with pass/fail taken from the tool result.
- **Turn boundaries.** A turn runs from one user prompt to the next prompt or the turn result. Sub-agent work belongs to the turn that launched it.
- **Retention.** `summarize-agent-edit-retention.ts` runs over `edits` and lands in `derived`. Its pool walk is extracted for [05](05-incidents.md)'s attribution, as 05 already says.

**Out of scope:**

- The follow-up session. It has its own sandbox and recording.
- Line attribution. It's per issue and needs Code's output, so it stays in [05](05-incidents.md) and reads `edits`.

**Size.** Prompt and assistant text are kept whole up to `SESSION_RECORD_MAX_TEXT_CHARS` (default 8,000), and the excess is truncated and flagged. Patches are kept as the ledger already caps them.

## Evidence keys

Existing keys are reused as-is: `E:<eventId>`, `M:<sessionId>#<ordinal>`, `C:<sha>`, `T:<milestone>`. They're already stable row identities, and `resolve-eval-evidence-keys.ts` resolves them.

New: **`D:<codeEditId>`** for a ledger row.

- It's added to `EvalEvidenceKind`, `toEvalEvidenceKey` / `parseEvalEvidenceKey`, and the resolver.
- It renders as a patch chip.
- Incidents ([05](05-incidents.md)) and Approach ([11](11-approach.md)) both cite edits by it.

## Storage

A new table, `assessment_session_record`:

| Column | Type | Notes |
|---|---|---|
| `id` | text pk | |
| `assessment_id` | fk → `assessment`, cascade | |
| `head_sha` | text | |
| `version` | integer | `SESSION_RECORD_VERSION` when built |
| `status` | `session_record_status` pgEnum + TS enum `SessionRecordStatus` | `building`, `ready`, `failed` |
| `cutoff_at` | timestamp | Rows received after this are not in the record |
| `record` | jsonb `SessionRecord`, nullable | Set when `ready` |
| `byte_size` | integer, nullable | For the inspector, and to watch growth |
| `built_at` | timestamp, nullable | |

- **Unique** on `(assessment_id, head_sha, version)`.
- It's **jsonb, not Storage.** The record dies with the assessment through the cascade, with no orphaned objects. A typical record is well under a megabyte, because the ledger already caps patches.
- **The record never crosses an Inngest step.** Consumers call `loadSessionRecord({ assessmentId, headSha })` inside the step that needs it, the same rule digests and incidents follow.
- **Frozen.** Once `ready`, a record is never rebuilt for the same version, and every re-run reads it. Bumping `SESSION_RECORD_VERSION` (a builder change) makes the next read build a new row. Old rows stay, so a stored analysis can still be traced to its input.

Generated migration, no hand fix.

## Building it

**The builder.** A pure helper, `buildSessionRecord(rows)`, in `src/lib/helpers/session-record/`:

- input: the loaded rows; output: the record;
- no I/O, unit-tested on fixture rows;
- the same fixtures [05](05-incidents.md) uses.

`loadSessionRecordRows` loads every source row received at or before the cutoff.

**The function:** `assessment-session-record-build` in `workers/workflows/session-record/build.ts`.

- **Triggers:**
  - `assessment/evals.requested`, the same event `run-evals` receives at collection, so the record starts building at submit;
  - `step.invoke` from consumers that need it before it's ready.
- **Concurrency:** keyed by `assessmentId`, limit 1, mode `queue`. A second invocation waits for the first, then finds the row ready.
- **Steps:**
  1. `read-or-claim`: if a `ready` row exists for this head and version, return its id. Otherwise insert or reuse a `building` row.
  2. `await-late-telemetry`: `sleepUntil(submittedAt + WORKBENCH_TELEMETRY_LATE_GRACE_MS)`. This **moves here** from the AI-collaboration function ([03](03-chain-orchestration.md)), because the record is what needs settled telemetry. A record built after the grace skips straight on.
  3. `build`: set `cutoff_at = now()`, load, build, write `record` and set `ready`. It's deterministic over rows up to the cutoff, so a retried step writes the same record.
- **Failure:** `onFailure` sets `failed`. Consumers settle as `failed` with "Couldn't assemble the session". A re-run of any consumer re-invokes the build, which retries a `failed` row.

**Consumers.** Each one `step.invoke`s the build function with `{ assessmentId, headSha }` and gets back the record id. One mechanism covers both cases:

- **Already built:** returns at once.
- **Still building:** the queue makes the call wait.

## Annotations

Some questions about a session need a model but are narrow, reusable and checkable. The first is "what was this prompt asking for?". These are **annotations**: small, categorical labels on items in the record, stored beside it, never inside it. The record stays LLM-free.

**Rules every annotation follows:**

- **Narrow.** It's a fixed categorical schema about one item (a prompt, a turn), never a free summary of the session.
- **Unprimed.** The prompt never names a grading dimension, so the label isn't biased toward a grade.
- **Quote-checked.** Every label quotes the span it relies on, and the verifier checks the span is present. A failed quote becomes `unclear`.
- **Versioned.** Each annotation kind has its own prompt version. A new version writes new rows.
- **Not graded until validated.** A scoring path ([07](07-ai-collaboration-judge.md)) may read an annotation only after [09](09-validation.md) measures its agreement against hand labels. Approach ([11](11-approach.md)) is descriptive and can read it from day one.

**Storage.** A new table, `assessment_session_annotation`:

| Column | Type | Notes |
|---|---|---|
| `id` | text pk | |
| `session_record_id` | fk → `assessment_session_record`, cascade | |
| `kind` | `session_annotation_kind` pgEnum + TS enum `SessionAnnotationKind` | `prompt_intent` only, for now |
| `version` | integer | the kind's prompt version |
| `subject_key` | text | The item's evidence key, e.g. the prompt's `E:` key |
| `value` | jsonb, typed per kind | |
| `quote` | text, nullable | The quoted span; null when `unclear` |

- **Unique** on `(session_record_id, kind, version, subject_key)`.

**Building.** An annotation kind is built by its own function, invoked like the record build: keyed by record and kind, `queue` mode, with idempotent inserts. Prompts go in batches of `SESSION_ANNOTATION_BATCH_SIZE` (default 40) per structured call, in turn.

### `prompt_intent`

The first annotation. One label per user prompt:

| Field | Values |
|---|---|
| `intent` | `explore` (understand code, ask a question), `plan` (ask for a plan or design), `implement` (build something new), `fix` (fix a named problem), `verify` (run or write tests, check something), `refactor`, `redirect` (change direction, undo, stop), `other`, `unclear` |
| `scope` | `whole_task`, `one_part`, `small_tweak`, `unclear` |

`PromptIntent` and `PromptScope` are TS-only enums, because the values live in jsonb.

- **Read by** Approach ([11](11-approach.md)), for phases and "how they asked".
- **Not read by** the AI-collaboration judge in this series. 07's `caught_mistake` asks its own, narrower question.

## Consumers

| Consumer | Reads |
|---|---|
| Incidents ([05](05-incidents.md)) | `turns`, `edits`, permission pairing, verify commands, `derived.retention` |
| Recording check ([06](06-targeted-recording-check.md)) | `recording`, the turn and prompt times that bound incident windows |
| AI-collaboration judge ([07](07-ai-collaboration-judge.md)) | `meta`, `sources`, `recording`, for coverage and missing-input lines |
| Approach ([11](11-approach.md)) | everything, plus `prompt_intent` |
| Code, Engineering process | nothing; they read the repository |
| Copilot | later, not in this series: a read tool over the record would replace ad hoc telemetry reads |

## Removed

Each one's removal is confirmed by grep in the PR.

- The **turn summariser** (`summarize-ai-collaboration-turns.ts`) is deleted by [07](07-ai-collaboration-judge.md) anyway.
- **`load-ai-collaboration-inputs.ts`:** what's left of it after 07 (coverage and retention) reads the record instead.
- **`read-ai-collaboration-settle-state.ts`:** replaced by step 2 of the build.

## Open questions

1. **Shorter settle.** The grace is 15 min, so nothing reading the record starts before then. An early settle would end the wait once every agent session has a `SessionEnd` and nothing has arrived for `SESSION_RECORD_QUIET_MS` (say 2 min), with the full grace as the fallback. It's worth it if recruiters open submissions quickly, but the capture CLI's flush timing needs checking first.

## Done when

- `buildSessionRecord` reproduces a hand-written record for each fixture, including:
  - sub-agent turns;
  - a plan-mode turn with its plan;
  - a rejected and a modified edit with their permission pairing;
  - a verify command that fails, then passes;
  - truncated text.
- A real dev assessment builds one `ready` row. Re-running AI collaboration reads the same row and builds nothing.
- Two consumers invoking the build at once produce one row.
- Bumping `SESSION_RECORD_VERSION` builds a second row and leaves the first.
- `D:` keys resolve and render as patch chips.
- `prompt_intent` labels a fixture session's prompts, and every non-`unclear` label carries a quote present in the prompt.
