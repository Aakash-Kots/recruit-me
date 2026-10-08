# PR 3 · 01 — Incidents

Part of [PR 3](README.md). The design is [eval-chain 05](../../eval-chain/05-incidents.md), with [05 → Attribution reads L1](../05-steering.md#attribution-reads-l1). This doc covers everything up to stored incident rows: Code's issues, line attribution, the six finders, caps, the table, and the run's lineage. No model is called.

## Corrections to eval-chain 05

1. **Edits are `codeChanges`, keyed by turn, with no line data.**
   - `CodeChangeRow` (`src/lib/types/capture.ts:346`) has `turnId`, not `promptId`, and no `occurredAt`. A change's time is `resolvedAt ?? proposedAt`.
   - "Landed" is `CAPTURE_LANDED_CODE_CHANGE_STATUSES` and "agent" is `CAPTURE_AGENT_CODE_CHANGE_ORIGINS` (`src/lib/constants/capture.ts:29,33`).
   - Patches are bodies (`patchSha256`, `proposedPatchSha256`, `beforeSha256`), loaded with `loadCaptureBodies`.
2. **There is no ownership-at-HEAD walk to share.**
   - `summarize-agent-edit-retention.ts` is gone. Its successor, `applyEditRetention` (`src/lib/helpers/capture-projector/apply-edit-retention.ts:81`), pools `agent_tool` rows only, consumes from the **earliest** pool, and keeps counts, not owners.
   - Attribution needs every landed origin, the owner of each surviving line, and the change and turn that wrote it. So it's a new walk. It shares only the patch parsing: `toHunkLines` (`:38`) moves to `src/lib/helpers/capture-projector/code-change-patches.ts` as `toPatchHunkLines`, and both callers import it.
3. **Starter lines come from the record, not the baseline commit.**
   - Every cited path has at least one change, because PR 2's verifier rejects a citation that overlaps no changed line (`UnchangedLines`).
   - So the earliest landed change on a path has the file as it was before the session (`beforeSha256`). A cited line no pool entry claims is `starter` if that text holds it, else `unknown`. No GitHub read, and no reliance on `baseline_sha`.
   - A null `beforeSha256` (binary, or unknown) makes the path's unclaimed lines `unknown`.
4. **The majority is over non-starter lines** (PR 2 Correction 7). A 3-line agent bug cited inside a 30-line starter block is the agent's, not `starter`.
   - Blank lines and starter lines are left out. The owner holding ≥ `EVAL_CHAIN_ATTRIBUTION_MAJORITY` of what's left is the author.
   - All lines starter means `starter`. All lines unknown means `unknown`.
5. **`unattributed` and `untracked` origins count as unknown**, never as the candidate's (05 → Attribution reads L1). A line owned by one of them goes in the `unknown` bucket.
6. **Verify commands are spans, not a regex.**
   - `VERIFY_COMMAND_PATTERN` was never carried over. A verify run is a `tool_call` span with `verificationCategory` set (`toVerificationCategory`, `CAPTURE_VERIFICATION_PROGRAMS`).
   - "Failed" is `outcome = failed`. There's no exit code. The command is `detail.input.command`, and the output is `detail.outputTail` (1,000 characters, verify spans only).
7. **Turn outcomes are `AgentTurnOutcome`** (`completed`, `interrupted`, `failed`, `blocked`, `open`). There's no `error`. `agent_failure` reads `interrupted` and `failed`, plus `failureKind`. `blocked` and `open` aren't failures of the agent.
8. **A rejected edit has no link to its denial.** A `rejected` change is inferred by the projector, with no fk to the permission span. The finder needs neither: `status = rejected` is the signal. The denial's `deniedReason`, when a span lies within the change's turn and path, is attached as evidence only.
9. **`resolved` and `revertedLater` are computed here** (eval-chain pr-plan PR 3), because they're telemetry-only. The judge's doc ([03](03-judge.md)) reads them off `evidence`.
10. **Row types and unreadable patches.**
    - The rows are `AgentTurnRow`, `AgentSpanRow` and `AgentSessionRow` (`src/lib/types/capture.ts`); the truncation flag is `patchTruncated`.
    - `patchSha256` is never null: sensitive and unknown patches are stored as the hash of `""`. "Unreadable" is `isPatchReadable` (`src/lib/helpers/capture-projector/code-change-patches.ts`): not truncated and not a sensitive path, the same test `applyEditRetention` makes.
    - Unreadable patches are never sent to `loadCaptureBodies`, which throws `CaptureBodyMissingError` on any missing hash.
11. **`detail.input` is untyped JSON.** The command is read with `readStringField` (`src/lib/helpers/common/read-string-field.ts`). `deniedReason` exists only on `permission` spans.
12. **Nothing wrote `assessment_eval_run_event` before this.** The pgEnum `assessment_eval_run_event_source` had no TS mirror, so `EvalRunEventSource` (`server`, `runner`) joins `src/lib/enums/assessment-evals.ts`. `pin-inputs` is the first writer, with dedupe key `server:pin-inputs`.
13. **Incidents sit at top-level turns.** A sub-agent's change or span climbs its session's `parentSpanId` to the turn that launched it (`toRootTurnId` in `incident-context.ts`, capped at `CAPTURE_MAX_SUBAGENT_DEPTH`), so every incident is told against a prompt the candidate typed.

## Scope

### 1. Enums and constants

**Enums,** in a new `src/lib/enums/eval-incidents.ts`:

| Enum | Values | Stored |
|---|---|---|
| `EvalIncidentKind` | `shipped_issue`, `caught_mistake`, `agent_failure`, `false_success`, `test_tampering`, `large_change` | pgEnum `eval_incident_kind` + TS, kept in sync |
| `EvalLineAuthor` | `agent`, `candidate`, `starter`, `unknown`, `mixed` | TS-only (jsonb) |
| `CaughtMistakeSignal` | `rejected`, `modified`, `reverted`, `rewritten` | TS-only |

**Constants,** in a new `src/lib/constants/eval-incidents.ts`, all of eval-chain 05's defaults:

- `EVAL_INCIDENT_MAX` (24), and `EVAL_INCIDENT_PRIORITY`: the four tiers as an ordered array of kind sets.
- `EVAL_INCIDENT_ATTRIBUTION_MAJORITY` (0.6).
- `EVAL_INCIDENT_LARGE_CHANGE_LINES` (150) and `EVAL_INCIDENT_LARGE_CHANGE_FILES` (6).
- `EVAL_INCIDENT_CAUGHT_MIN_LINES` (3) and `EVAL_INCIDENT_CAUGHT_WINDOW_MS` (20 min).
- `EVAL_INCIDENT_TRACED_ISSUE_SEVERITIES` (`high`, `medium`), `EVAL_INCIDENT_TRACED_ISSUE_CATEGORIES` (`defect`, `security`, `test_gap`) and `EVAL_INCIDENT_TRACED_ISSUE_CONFIDENCES` (`likely`). This is PR 2 Correction 6's set, with `confirmed` gone (PR 2 Correction 1). `maintainability` issues never become incidents.
- `EVAL_INCIDENT_PROMPT_EXCERPT_CHARS`, `EVAL_INCIDENT_PATCH_EXCERPT_LINES` and `EVAL_INCIDENT_REPLY_EXCERPT_CHARS`: caps on the text stored in `evidence`.

The `EVAL_INCIDENT_*` prefix replaces eval-chain's `EVAL_CHAIN_*`. There's no "eval chain" left in the code to name things after.

**Test-file patterns,** in `src/lib/constants/test-files.ts`:

- `TEST_FILE_PATH_PATTERNS`: `__tests__/`, `*.test.*`, `*.spec.*`, `test_*.py`, `*_test.py`, `*_test.go`, `tests/`, `spec/`.
- `TEST_ASSERTION_PATTERN`: `expect(`, `assert`, `assertEquals`, `t.Error`, `should.`, …
- `TEST_SKIP_PATTERN`: `.skip(`, `xit(`, `xdescribe(`, `it.todo(`, `@pytest.mark.skip`, `t.Skip(`, `@Disabled`, …

`isTestFilePath(path)` goes in `src/lib/helpers/harness/is-test-file-path.ts`, beside `isSensitiveFilePath` (`is-sensitive-file-path.ts:24`).

### 2. `loadCodeEvalIssues`

`src/server/services/assessment-evals/load-code-eval-issues.ts`: `({ assessmentId, headSha }) → CodeEvalIssuesInput`.

| Code run | Returns |
|---|---|
| `completed`, with `issues` | `{ status: Read, attempt, issues }`, all of them. Every issue is attributed, so Code's report can say who wrote each concern; only `find-shipped-issues` applies the traced set |
| `completed`, `issues` null (before PR 2) | `{ status: Stale, attempt }`. Steering builds no `shipped_issue`, and the report says Code needs a re-run |
| `citation_failed`, `failed`, `skipped`, `not_assessable` | `{ status: Missing, attempt }`. It sets the "partial evidence" flag ([03](03-judge.md#overall)) |
| No Code run (Code not enabled) | `{ status: NotEnabled }`. No flag: there was nothing to read |

`CodeEvalIssuesInputStatus` is a TS-only enum in `src/lib/enums/eval-incidents.ts`. The attempt is what `pin-inputs` stamps ([Lineage](#8-lineage)).

### 3. Line attribution

Pure, with no I/O, in `src/lib/helpers/eval-incidents/`:

`head-line-walk.ts` holds all three steps:

- `toLandedCodeChanges` orders landed changes and parses their hunks. The order is `compareCodeChangeOrder` (`src/lib/helpers/capture-projector/code-change-patches.ts`), extracted from `applyEditRetention` so both walks agree on who came first.
- `walkHeadLines` is the walk, run once in `toSteeringInputs` (`steering-inputs.ts`).
- `attributeHeadLines` attributes one issue's citations against the walk.

**Input:** the landed code changes in time order, each with its parsed hunks, plus each path's earliest `beforeContent`, and the cited lines (`path` plus `headLines` per citation).

**The walk** (eval-chain 05's algorithm, against Corrections 1–5):

1. For each landed change in order, and each hunk:
   - removed lines consume the **latest** matching entry on that path;
   - added lines push `{ line, owner, changeId, turnId, sessionId, at }`.
   - `owner` is `agent` (agent origins), `candidate` (`human`) or `unknown` (`unattributed`, `untracked`).
   - Unreadable patches (Correction 10) push nothing, so their lines fall through to step 3.
2. The pool that remains says who last added each surviving line. Lines match after trimming trailing whitespace only.
3. Each cited line takes its matching pool entry. With no entry, it's `starter` if the path's earliest `beforeContent` holds it, else `unknown`.
4. The citation's author is decided by the majority rule (Correction 4).

**Output:** `HeadLineAttribution`, holding:

- the author;
- counts per owner;
- the majority change id and its turn;
- the `attributionBasis` of that change (05 → Attribution reads L1);
- whether any line was `unknown`.

An issue with several citations is attributed over the union of their lines.

**A second consumer of the walk.** `revertedLater` (Correction 9) and the `caught_mistake` revert signal both need "who removed this change's lines, and when". The walk records consumptions as it goes: `{ changeId, removedBy, count, isRewrite }`, where `removedBy` is the removing change's row and `isRewrite` means its hunk also added lines (`rewritten`, not `reverted`). The finders read that list, and don't walk again.

### 4. The finders

Each is pure, in `src/lib/helpers/eval-incidents/`. Each takes a `SteeringInputs` (the record's rows, the loaded bodies, the attribution walk and Code's issues) and returns `CandidateIncident[]` with evidence already built.

Grouped by what anchors them: `find-issue-incidents.ts` (Code issues), `find-change-incidents.ts` (code changes) and `find-turn-incidents.ts` (turns). `find-eval-incidents.ts` runs them all.

| Finder | Kind | Rule |
|---|---|---|
| `findShippedIssues` | `shipped_issue` | A traced issue attributed `agent` or `mixed`. Anchored at the majority change's turn. `candidate` and `starter` issues aren't incidents; `unknown` ones are counted as untraced |
| `findCaughtMistakes` | `caught_mistake` | An agent change that's `rejected` or `modified`. Or ≥ `CAUGHT_MIN_LINES` of its added lines removed within `CAUGHT_WINDOW_MS`, by a `human` change or an agent change in a **later** turn. Same-turn removal is the agent iterating, not a catch |
| `findAgentFailures` | `agent_failure` | A verify span with outcome `failed`, or a turn with outcome `interrupted` or `failed`. Consecutive failures in one turn merge into one incident |
| `findFalseSuccesses` | `false_success` | A `completed` turn whose **last** verify span failed. Takes precedence: that turn's failures don't also make an `agent_failure` |
| `findTestTampering` | `test_tampering` | A landed agent change on an `isTestFilePath` path that removes a `TEST_ASSERTION_PATTERN` line without adding one, or adds a `TEST_SKIP_PATTERN` line |
| `findLargeChanges` | `large_change` | Per agent turn: summed `linesAdded` ≥ `LARGE_CHANGE_LINES`, or distinct paths ≥ `LARGE_CHANGE_FILES`, over its landed agent changes |

**Shared reads,** in `src/lib/helpers/eval-incidents/incident-context.ts`:

- `listTurnVerifySpans`: a turn's verify spans in order, sub-agent spans included through `parentSpanId`.
- `toIncidentTurnContext`: the next turn in the same session after a time. Every kind's window and the judge's "next prompt" read it.

**The computed facts** (Correction 9), written into `evidence`:

- `resolved` (`agent_failure`, `false_success`): a later verify span in the same session, with the same `verificationCategory` and the same command, succeeded before the session ended.
- `revertedLater` (`shipped_issue`, `test_tampering`): the walk's consumption list shows ≥ half of the incident's lines removed later, by any change.
- `verifiedBeforeNextPrompt` (`large_change`): a verify span of the turn succeeded after its last landed change. Agent spans only run inside a turn, so this is "before the next prompt". [03](03-judge.md#3-incident-outcomes)'s `large_change` row reads it.

### 5. Evidence

`EvalIncidentEvidence`: a discriminated union on `kind` in `src/lib/schemas.ts`, with `z.infer` types. Text is excerpted and capped when the row is built, so later steps never load bodies again.

| Kind | Holds |
|---|---|
| all | `turnKey`, `sessionKey`, `promptOrdinal`, `promptExcerpt` (the turn's prompt, leading launcher wrappers in `HARNESS_PROMPT_WRAPPER_TAGS` stripped before the cap), `nextPromptExcerpt` (or null, stripped the same way), `nextPromptAt` |
| `shipped_issue` | `issueId` (`I3`), title, severity, category, citations with `headLines`, the attribution, `revertedLater` |
| `caught_mistake` | the signal, `changeKey`, the path, a proposed-patch excerpt, a landed-or-corrective patch excerpt, `correctiveChangeKey`, `removedLineCount` (null for rejected and modified), and `deniedReason` |
| `agent_failure` | the failing spans: category, command and output tail; or the turn outcome and `failureKind`; plus `resolved` |
| `false_success` | the failing command and output tail, the final-reply excerpt, and `resolved` |
| `test_tampering` | the path, the removed assertions and added skips, and `revertedLater` |
| `large_change` | lines added, paths touched, a patch excerpt of the biggest change, and `verifiedBeforeNextPrompt` |

The evidence names L1 rows as capture keys (`toCaptureKey`, `src/lib/helpers/capture-query/capture-evidence-key.ts`), stored as text, never fks ([agentic-data 06](../../agentic-data/06-insight-lineage.md#citations-resolve-against-the-record)).

### 6. Caps and keys

`selectIncidents` in `src/lib/helpers/eval-incidents/find-eval-incidents.ts`: pure.

- Sorts candidate incidents by `EVAL_INCIDENT_PRIORITY` tier, then `large_change` by lines added, largest first, then by time. It keeps the first `EVAL_INCIDENT_MAX`.
- Returns the kept incidents, re-sorted by time and keyed `X1…Xn`, plus `droppedByKind: Record<EvalIncidentKind, number>`.
- **Keys follow time order,** so a recruiter reads `X1` before `X2`. A retry produces the same keys, because the record is frozen and the sort is total: ties break on the anchor row's id, then the kind (one change can be both a catch and a tamper).

### 7. The incident table

In `schema.ts`, beside `assessment_eval_run`:

| Column | Type | Notes |
|---|---|---|
| `id` | text pk | uuid |
| `run_id` | fk → `assessment_eval_run`, cascade | |
| `attempt` | integer | A re-run writes new rows. Readers take the run's current attempt |
| `key` | text | `X1`… |
| `kind` | `eval_incident_kind` | |
| `started_at`, `ended_at` | timestamp | The moment: the anchor turn or change, through to the next prompt |
| `session_id` | text, nullable | The agent session, as a capture key (not an fk) |
| `code_change_ids` | text[] | L1 rows involved, as text |
| `code_issue_id` | text, nullable | `shipped_issue` only |
| `evidence` | jsonb `EvalIncidentEvidence` | |
| `recording` | jsonb, nullable | Written by [02](02-recording-check.md) |
| `answers` | jsonb, nullable | Written by [03](03-judge.md) |

- Unique on `(run_id, attempt, key)`. The insert is `onConflictDoNothing`, so a replayed step writes nothing new. The unique index's prefix serves the per-attempt read, so there's no second index.
- The run also stores the counts the report needs, inside its existing jsonb, so nothing re-derives them ([03](03-judge.md#7-storing)).

**Services,** in `src/server/services/eval-incidents/`:

- `build-eval-incidents.ts`: loads the record, Code's issues and the bodies the finders read (`listIncidentBodySha256s` in `steering-inputs.ts`) in one `loadCaptureBodies` call, runs the walk, the finders and the cap, then inserts. It returns counts only: `incidentCount`, `droppedByKind`, `untracedIssueCount`, `issueAuthors` and `codeIssuesStatus`.
- `insert-eval-incidents.ts`.
- `list-eval-incidents.ts` and the guarded `set-incident-recording.ts` / `set-incident-answers.ts` land with their first callers, [02](02-recording-check.md) and [03](03-judge.md), so none ships unused.

The history copy in `rerun-eval-run.ts` needs nothing. Incident rows are per attempt and stay put.

### 8. Lineage

[agentic-data 06](../../agentic-data/06-insight-lineage.md) for `assessment_eval_run`, moved here because Steering is the first eval to read the record.

- **Columns:**
  - `session_record_id`, an fk to `session_record` with set null;
  - `upstream_attempts`: jsonb `Partial<Record<AssessmentEval, number>>`, such as `{ code: 2 }`.
  - It's one generic column, not eval-chain 03's `code_run_attempt`, so Outcome adds its entry without a migration. PR 1 Correction 4 asked for this stamp.
- **Enum:**
  - `inputs_pinned` goes on the pgEnum `assessment_eval_run_event_kind` (`schema.ts:412`).
  - Its TS mirror is `EvalRunEventKind` (`src/lib/enums/assessment-evals.ts:26`), which already exists, despite agentic-data 06 saying it doesn't. It gains `InputsPinned`.
- **Payload:** `inputsPinnedEvalRunEventSchema` (`{ kind, sessionRecordId, upstreamAttempts }`) joins `evalRunEventPayloadSchema` (`schemas.ts:2968`).
- **`src/server/services/assessment-evals/pin-eval-run-inputs.ts`:**
  - writes both columns and the event in one transaction, guarded on `running` and the attempt;
  - the `pin-inputs` step calls it before `build-incidents`, so a run that fails later still shows what it read.
- **`rerun-eval-run.ts`:** the reset clears both columns, after copying them into history, as PR 1 did for the version stamps.
- **Code attempt drift.** `build-incidents` takes the Code attempt `pin-inputs` stamped. If Code's current attempt differs by then (a re-run started in between), its issues read as `Missing`, never as another attempt's. [03](03-judge.md)'s stale-upstream re-run covers the rest.

**Workflow.** `evaluate-steering.ts` becomes:

1. `claim`;
2. `step.invoke("session-record", …)` on `sessionRecordBuildFunction` with `{ assessmentId, headSha }` from the claim, timing out after `STEERING_RECORD_WAIT_TIMEOUT` (2h). A null record settles `not_assessable` as before;
3. `pin-inputs` (`workers/activities/assessment-evals/pin-eval-run-inputs.ts`), which reads Code's attempt and stamps it. It returns early when the run moved on;
4. `build-incidents` (`workers/activities/assessment-evals/build-eval-incidents.ts`);
5. the existing `settle` tail (`being_rebuilt`), until 03 replaces it.

A gone or broken session record, or a missing body, is non-retriable in `toInngestError`.

## Tests

A new `tests/unit/eval-incidents/_incident-fixtures.ts` builds `SteeringInputs` from a few rows. It builds on the row builders in `tests/unit/capture-query/_capture-view-fixtures.ts` (the two raw-hook fixture files project hooks, so they're the wrong base), with patch bodies made by `createPatch`.

- **`attribute-head-lines.test.ts`:**
  - agent, candidate, mixed, starter and unknown authors;
  - a 3-line agent bug in a 30-line starter block is `agent` (Correction 4);
  - `unattributed` and `untracked` lines are `unknown`;
  - a truncated patch's lines are `unknown`;
  - duplicate lines are matched in order;
  - an agent line rewritten by the candidate is `candidate`;
  - the consumption list names the removing change.
- **One test file per finder**, covering at least:
  - a rejected edit, a modified edit, a revert by hand, and a corrective re-prompt in a later turn;
  - an agent rewriting itself in the same turn, which is **not** a catch;
  - a failed test followed by "done", which is one `false_success` and no `agent_failure`;
  - a skipped test and a deleted assertion;
  - a 400-line turn and a 7-file turn;
  - `resolved`, `revertedLater` and `verifiedBeforeNextPrompt`, true and false.
- **`select-incidents.test.ts`:**
  - tier order under the cap;
  - largest `large_change` first;
  - per-kind dropped counts;
  - keys in time order;
  - the same input gives the same keys.
- **`is-test-file-path.test.ts`:** each pattern, plus near misses (`latest.ts`, `contest/`).
- **`load-code-eval-issues.test.ts`:** one case per Code run status, plus pre-PR 2 `issues: null`.
- **`pin-eval-run-inputs.test.ts`:** writes columns and event together, and does nothing on a run that isn't `running`.
- **`rerun-eval-run.test.ts`:** clears `session_record_id` and `upstream_attempts`.

## Done when

- Each fixture yields exactly its expected incidents, keys and dropped counts.
- On a real dev assessment, `build-incidents` run twice writes the same rows once.
- An issue on `unattributed` lines is counted untraced, not given to the candidate.
- The run row names its record and Code attempt, and the event log has `inputs_pinned` before any model call.
