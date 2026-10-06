# PR 4b — Recording observations

`feat(capture): whole-session recording observations`

Part of [pr-plan](pr-plan.md). Builds [11](11-recording-observations.md), plus the three pieces of [07](07-query-api.md) a window's context needs: the `CaptureView` record source, `getWindow` over a time range, and `renderCaptureRows`. Checked against `main` @ `7981dce` (PR 4 merged).

After this PR, every ready session record of a recorded attempt gets one `recording_observation` run. Gemini watches every covered minute of the screen recording in five-minute windows, and what it saw is stored as neutral, time-ranged `capture_annotation` rows: the foreground app and activity, AI use the harness didn't capture, and things said aloud. As in PRs 2–4, **nothing reads the rows yet**. The first readers are PR 5 (`getWindow`'s observation lane, `resolveEvidence`, the copilot) and eval-chain 11 (Approach).

**Status: built, calibration not yet run.** All three checkpoints are committed on `aakashpr4b-overview`, with migration 0101. The [Targets](#targets) wait on the three scripted fixtures being recorded and labelled.

## Decisions

| Decision | Detail |
|---|---|
| **Three checkpoints, one PR** | One branch, one migration, one merge, reviewed as three commit groups that each pass `bun run check`: [1, storage + the window context](#checkpoint-1--storage--the-window-context), [2, the labeller](#checkpoint-2--the-recording_observation-labeller), [3, calibration](#checkpoint-3--calibration) |
| **A run's rows are written once, at completion** | As for `prompt_intent`. Each window step returns its normalised items, and Inngest memoizes them. The `write` step inserts every row and completes the run in one transaction. A retried window step re-observes only that window, and a run is either complete or has no rows ([Corrections](#corrections-to-11-07-and-the-pr-plan)) |
| **Eligibility reads the frozen stamp and the live one** | The run is `unavailable` if the record froze an unstamped or settled recording, or if the footage has been purged since then |
| **Readers land with their first caller** | PR 4's rule. `getWindow` ships with time ranges over L1 rows only, which is what a window's context needs. The observation lane in `getWindow`, turn ranges, patches, `O:` parsing and `resolveEvidence` ship with PR 5, their first reader. This PR only *writes* `O:` keys (as row ids) |
| **Calibration gates readers, not this merge** | Nothing reads observations until eval-chain 11, so accuracy can't mislead anyone yet. This PR builds the calibration harness and runs it once, recording cost and baseline accuracy here. Approach doesn't read the kind until the [targets](#targets) are met |
| **`W<ordinal>` window keys** | Numbered from 1 in time order over the record's covered screen rows, so a re-run rebuilds the same keys. Today's `RecordingObservationWindow.key` (the first segment's id) is replaced |
| **Old `O:<n>.<n>` keys stay readable** | Stored citations from retired `observed_workflow` runs still render through `parseEvalEvidenceKey`'s `RecordingMoment` arm. New keys are `O:<uuid>`, which has a different shape. The two never meet in one run |

## Corrections to 11, 07 and the pr-plan

Places where the code, or a closer look, differs from 11, 07 or the pr-plan. For this build, these win.

- **The calibration harness is gone.** 11 says "`score-recording-calibration.ts` and `bun run eval:recording` already score activity agreement", but #181 deleted the runner (`scripts/eval/run-recording-observation-calibration.ts`), its fixture loader and the `eval:recording` script. Only the pure scorer and the fixture schema survive, and only their tests call them. The fixtures were never committed: they lived in the gitignored `.context/recording-fixtures/`. [Checkpoint 3](#checkpoint-3--calibration) rebuilds the runner, and the fixtures have to be labelled again.
- **The widened model unique can't be written as 11 says.** 11 has `(run_id, subject_key, item_key)` `NULLS NOT DISTINCT`. Every rule row has a null `run_id`, so with nulls not distinct they'd all collide: the first 0100 failed for exactly this reason. With nulls distinct, a `prompt_intent` row's null `item_key` turns uniqueness off for that kind. Keeping today's `(run_id, subject_key)` doesn't work either, because it rejects two steps in one run that cite the same turn. Instead, today's constraint is replaced by **two partial unique indexes**, which Drizzle supports (`uniqueIndex().on().where()`); it has no `nullsNotDistinct` for indexes:
  - `capture_annotation_item_unique` on `(run_id, item_key) where item_key is not null`, which covers observation rows;
  - `capture_annotation_subject_unique` on `(run_id, subject_key) where run_id is not null and item_key is null`, which keeps `prompt_intent`'s key as it is.
  The rule unique gains `item_key` as the pr-plan says. Neither predicate names a new enum value.
- **Per-window writes break PR 4's run invariant.** 11 has each observe step delete and insert its window's rows. `claimAnnotationRun` reopens a failed run on the grounds that "It holds no rows, since a run's rows are written in the same transaction that completes it". Per-window writes would leave a failed run with partial rows that a reader can't tell apart from a finished run. Instead, steps return their items and `write` inserts them ([Decisions](#decisions)). Step output is about 5 KB per window, or about 90 KB for 90 minutes.
- **L1 rows hold body hashes, not text.** 07 has `renderCaptureRows({ rows, budgetChars })` print prompts and replies, but `AgentTurnRow` carries `promptSha256`, `finalReplySha256` and `planSha256`. `getWindow` returns rows. The caller loads the bodies those rows name with `loadCaptureBodies` (PR 4) and passes them in: `renderCaptureRows({ rows, bodies, budgetChars })`. The window's labeller loads only the bodies in its range.
- **The labeller is `prompt_intent`-shaped.** The workflow is `workers/workflows/capture-annotations/label.ts`, not 11's `capture/annotation-label.ts`. `claimAnnotationRun` hard-codes `CAPTURE_PROMPT_INTENT_VERSION` and returns `turnIds`. The event's `kind` is `z.literal(PromptIntent)`. The claim becomes kind-agnostic (`{ runId, isCompleted }`, with the version read from `CAPTURE_ANNOTATION_VERSIONS`). Each kind lists its items in its own step, and the workflow branches on `kind`.
- **No `CAPTURE_ANNOTATION_KINDS` registry.** PR 4 left it for 4b, as `{ version, listItems, buildMessages, schema, verify }`. Video doesn't fit that shape: it has no text batches and no quote check. What's genuinely shared is the version, so a `Record<CaptureModelAnnotationKind, number>` is all that's added.
- **Eligibility can't come from the live stamp alone.** The record already froze `recording.stamp`. A live re-read can find a stamp that the record's (provisional) coverage rows predate. The frozen stamp decides "finalized and analysable", and the live read only adds `FootageDeleted` ([Decisions](#decisions)).
- **The whole observation pipeline is orphaned.** Since #181, only tests call `observeRecordingWindow`, `normalizeWindowObservation`, `buildWindowObservationRequest`, `renderWindowContext` and `listRecordingObservationMoments`. Eval-chain 06 hasn't landed, so the decision-point types and enums (`DecisionPointSource`, `DecisionPointOutcome`, `ObservedDecisionOutcome`, `ReviewDepth`) and their constants are deleted, not moved. `listRecordingObservationMoments` is deleted too: PR 5's `resolveEvidence` labels `O:` rows itself.
- **Today's schema has more judgement than 11 lists.** Unhooked moments carry a `reviewDepth`, which goes too. `saidAloud` is "only when it explains a decision. Don't transcribe" with a paraphrased `note`. Version 2 keeps verbatim quotes about the work and still ignores personal content.
- **The labeller's error mapping doesn't know Gemini.** `workers/activities/capture-annotations/to-inngest-error.ts` maps only `StructuredCompletion` errors. The `recording_observation` steps need the eval mapping's Gemini arms: a quota error waits `RECORDING_OBSERVATION_QUOTA_RETRY_MS`, and an unconfigured key or a failed file upload is non-retriable.
- **The brief loader went with #181.** `loadRecordingObservationBrief` (the role assessment's title and body) is restored as `load-observation-brief.ts`.

Found while building, beyond the above:

- **There is no `D:` key helper.** Only `toCaptureEvidenceKey` (`E:`) existed. `to-capture-change-key.ts` adds `D:<id>`, and commits reuse the `C:<sha>` spelling of the workbench reasoning keys.
- **There is no L1 row union.** `CaptureRowSet` holds one array per table, so `getWindow` returns `CaptureWindowRow`, discriminated on a TS-only `CaptureWindowRowKind` (turn, span, code change, human action, commit, media coverage), each with a `depth`.
- **Turns don't link to sub-agents directly.** The path is turn → `AgentSpanRow.turnId` ← `AgentSessionRow.parentSpanId` ← the sub-agent's turns. `getWindow` follows it to nest them.
- **Row times differ by kind.** A code change runs from `proposedAt ?? resolvedAt` to `resolvedAt`, and a commit is the instant `committedAt`. An open `endedAt` counts as the start. Overlap is `start <= to and end >= from`.
- **The stamp has no "not finalized" reason.** `RecordingEvalStamp` is `{ isStamped, settleReason }`, so `AssessmentEvalSettleReason.RecordingNotFinalized` and its sentence are added. Both are TS-only.
- **`RECORDING_OBSERVATION_PARALLEL_WINDOWS` never existed.** It's new, at 4.
- **Segments have no `kind` column.** The stream is on the segment and a take is its `recordingId`. `loadRecordingRows` returns both streams, so the caller keeps screen segments. A gap is more than `ASSESSMENT_RECORDING_GAP_TOLERANCE_MS` (3 s), the deleted cutter's rule.
- **Two places narrow the annotation kind.** `CAPTURE_EAGER_ANNOTATION_KINDS` was typed to `PromptIntent` alone, and `failAnnotationRun`, not just the claim, hard-coded `CAPTURE_PROMPT_INTENT_VERSION`. Both now read `CAPTURE_ANNOTATION_VERSIONS[kind]`.
- **Nothing loaded the frozen metrics yet.** `loadCaptureView` is their first reader: `capture_annotation` rows with the record's id and a null `run_id`.
- **`CaptureAnnotationRow` is parity-tested** against the table select, so `compute-capture-features.ts` sets the three new fields to `null`.
- **A clip Gemini can't process fails its window, not the run.** A `GeminiFileProcessingError` is non-retriable, so mapped at the step it would fail the whole run. `observeRecordingWindow` catches it per window and returns a `failed` window row instead. Quota and configuration errors still propagate.
- **Context turn keys are the rendered ones.** `renderCaptureRows` also returns `keptRowCount`, so `contextTurnKeys` holds only turns the model was shown. A turn dropped at the budget can't be cited.
- **`--model` needed a seam.** `RecordingObservationTuning.windowSegments` was dead (windows are cut by the constant), so it's replaced by `modelId`. `createVideoCompletion` calls and prices that model.

## Scope

### Checkpoint 1 — Storage + the window context

#### 1.1 Columns, kind, indexes

As [11, Storage](11-recording-observations.md#storage):

- `recording_observation` on `capture_annotation_kind`.
- `capture_annotation.range_start`, `range_end` (timestamp, nullable) and `item_key` (text, nullable).
- The range check `(range_start is null) = (range_end is null) and (range_start is null or range_start <= range_end)`.
- The two partial unique indexes and the wider rule unique ([Corrections](#corrections-to-11-07-and-the-pr-plan)).

`CaptureAnnotationRow` gains `rangeStart`, `rangeEnd` and `itemKey`; every live, frozen and `prompt_intent` row carries `null` for all three. `CaptureAnnotationValue` gains `RecordingObservationValue`, a union on `item` (`RecordingObservationItem`, TS-only: `window`, `step`, `unhooked_agent`, `said_aloud`).

#### 1.2 The record view

From [07](07-query-api.md#one-implementation-one-source), the record source only:

- `CaptureView` (`scopeId`, `sources`, `rows`, `annotations`, `origin`) and `CaptureViewSource` in `src/lib/types/capture.ts`. `origin` is `{ kind: "record", sessionRecordId }`. ~~`live` arrives in PR 5.~~ Dropped 2026-10-05: the copilot answers only about submitted attempts, from their record ([pr5, Decisions](pr5-query-api.md#decisions)).
- `loadCaptureView({ kind: "record", sessionRecordId, annotationRunIds })` in `src/server/services/capture-query/load-capture-view.ts`. It loads the record (`loadSessionRecord`), the record's frozen metric rows, and the rows of the given runs. The labeller passes no runs.

#### 1.3 `getWindow` and `renderCaptureRows`

- `getWindow({ view, range: { kind: "time", from, to } })` in `src/lib/helpers/capture-query/get-window.ts`. It returns every L1 row that overlaps the range, in time order: turns, spans, code changes, human actions, commits and media coverage. A sub-agent's turns sit inside the parent turn that launched them. It's pure and has no budget.
- `renderCaptureRows({ rows, bodies, budgetChars, toTimeLabel })` in `render-capture-rows.ts`. One line per row, keyed (`E:`, `D:`, `C:`), indented under its turn, with prompt and reply previews capped at `CAPTURE_QUERY_PREVIEW_CHARS` (300). **Rows are dropped whole, never cut**, and it returns `truncated`. `toTimeLabel` lets the labeller print clip-relative times (`toClipTimeLabel`), while PR 5's tools print the wall clock.
- `CAPTURE_QUERY_PREVIEW_CHARS` and `CAPTURE_QUERY_WINDOW_MAX_ROWS` are added to `src/lib/constants/capture.ts`. The rest of 07's budgets ship with PR 5.

#### 1.4 `buildObservationWindows`

`buildObservationWindows({ mediaCoverage, segments })` in `src/lib/helpers/recording-observations/build-observation-windows.ts`. It's pure:

- It takes the record's covered `screen` rows, and the uploaded screen segments whose start falls inside them (loaded live from `assessment_recording_segment`).
- It cuts each covered row into windows of up to `RECORDING_OBSERVATION_WINDOW_SEGMENTS` (5) consecutive segments. A gap, or a new take, ends a window.
- It numbers windows `W1`, `W2`… in time order. A window is `{ key, ordinal, startedAt, endedAt, clips }`, with today's `RecordingObservationClip`s.

### Checkpoint 2 — The `recording_observation` labeller

#### 2.1 The answer schema and prompt (version 2)

`recordingObservationSchema` replaces `recordingWindowObservationSchema` in `src/lib/schemas.ts`. It follows [11, Schema](11-recording-observations.md#schema):

- `visibility`.
- `steps[]` of `{ clip, start, end, app, activity, description, turnKey? }`.
- `unhookedAgentMoments[]` of `{ clip, at, tool, description }`.
- `saidAloud[]` of `{ clip, at, quote }`.

`buildWindowObservationRequest` loses the `<questions>` block, the decision instructions and `notable`. It gains three instructions:
- `turnKey`: name the `E:` turn a step relates to, from the context only.
- Unhooked moments: report only AI use the context does not show. Claude Code's own UI is not unhooked.
- Said aloud: give verbatim quotes about the work.

`RECORDING_OBSERVATION_PROMPT_VERSION = 2`.

#### 2.2 Normalising

`normalizeWindowObservation({ observation, window, contextTurnKeys })` keeps today's rules:
- times are converted from clip offsets to the wall clock, and are dropped if they don't parse;
- steps are sorted, trimmed so they don't overlap, and capped;
- text is clipped.

It adds one rule: a `turnKey` not in `contextTurnKeys` is set to null and the step is kept. It returns a JSON-safe `NormalizedWindowObservation`: the window row plus its items, each with a range and an `item_key` (`W3`, then `W3.1`… in a fixed order of steps, unhooked moments, then said aloud). An `unreadable` window returns no items.

#### 2.3 Observing one window

`observeRecordingWindow({ assessmentId, window, contextText, contextTurnKeys, tuning? })` loses `decisionPoints` and keeps everything else as it is: upload, call, one re-ask with the schema error, and `failed` after two unusable answers. A clip Gemini can't process also gives `failed`. `observeRecordingObservationWindow({ sessionRecordId, windowKey, tuning? })` in `src/server/services/capture-annotations/` drives one window:

1. Load the record view.
2. Rebuild the windows (`loadObservationWindows`) and pick the one keyed.
3. Load the brief (`load-observation-brief.ts`).
4. `getWindow` over the window's range.
5. `loadCaptureBodies` for the rows' hashes.
6. Build the context with the pure `buildObservationContext` (`src/lib/helpers/recording-observations/`): the brief capped at `RECORDING_OBSERVATION_BRIEF_CHARS`, then `renderCaptureRows` within what's left of `RECORDING_OBSERVATION_CONTEXT_CHARS`, with clip-relative times.

`listObservationWindows({ sessionRecordId })` sits beside it, for the `list-windows` step and the calibration runner.

`render-window-context.ts` is deleted.

#### 2.4 The workflow

`capture-annotation-label` keeps its trigger, concurrency key and `onFailure`. The event's `kind` widens to `z.enum([PromptIntent, RecordingObservation])` (`CaptureModelAnnotationKind`). For `recording_observation` the steps are:

1. **`check-footage`.** Load the record's `recording.stamp`, and re-read the live stamp only for `FootageDeleted`. If the record's stamp is unstamped or settled, or the footage has since been deleted, return `{ kind: "unavailable", reason }` and claim nothing.
2. **`read-or-claim`.** As today, now kind-agnostic. A completed run returns `{ kind: "run", runId }`.
3. **`list-windows`.** `buildObservationWindows` over the record. It returns window keys only.
4. **`observe-<windowKey>`.** One step per window, run in groups of `RECORDING_OBSERVATION_PARALLEL_WINDOWS` (4). Each step loads its own context and clips, observes, normalises, and returns `NormalizedWindowObservation` plus its usage. A `failed` window returns a `failed` window row, never a throw.
5. **`write`.** `writeAnnotationRun` gains a recording arm. It inserts one row per item plus one per window, each with `kind = recording_observation`, `producer = model`, `run_id` and `session_record_id` set, a random id, the range and `item_key`. A step row's `subject_key` is its `turnKey`. `item_count` counts item rows, and `unclear_count` counts `unreadable` and `failed` windows. A record with no covered screen minutes completes with zero rows.

`prompt_intent`'s steps are unchanged apart from listing its turns in a `list-items` step after the claim. The function returns `{ kind: "run", runId } | { kind: "unavailable", reason }` for both kinds.

#### 2.5 Eager, model, ledger

- `CAPTURE_EAGER_ANNOTATION_KINDS` gains `RecordingObservation`. The session-record build's `announce` step already sends one event per kind.
- `MODEL_RECORDING_OBSERVATION = "gemini-3.8-flash"`. `GEMINI_MODEL_PRICES` already prices it at about $0.75 per M input tokens.
- Usage is ledgered per call by `createVideoCompletion` under `LlmCallStage.RecordingObservation`, as today. `capture_annotation_run.model_id` is the serving model of the last observed window.

### Checkpoint 3 — Calibration

This is how we find out whether observations are accurate enough to build on.

#### Fixtures

Fixtures are **scripted sessions**, recorded by you on the dev stack. Each is a real timed attempt, 20–30 minutes long, following a written script. That way the labels are known before any footage is watched. Three fixtures cover the cases Approach depends on:

| Fixture | Script |
|---|---|
| `mixed-work` | Read the brief (2 min) → prompt Claude Code → review its diff in the editor → read docs in a browser (3 min) → run the tests → idle (2 min) → commit |
| `off-harness-ai` | Ask ChatGPT in a browser for an approach (3 min) → paste it into a prompt → Copilot or Cursor inline suggestions in the editor (2 min) → run the app and click through it |
| `quiet-and-noisy` | Long reading with no input (4 min) → a non-work tab (1 min) → say three sentences about the plan aloud → a fast burst of agent turns |

Labels go in `.context/recording-fixtures/<name>.json` (gitignored, as before). They're checked against wall-clock times in the Recording sheet after the session. `recordingCalibrationFixtureSchema` is retargeted:
- `activities[]` stays;
- `decisions[]` goes;
- `unhookedAgentMoments[]` (`{ at, tool }`) and `saidAloud[]` (`{ at, quote }`) are added.

#### The runner

`bun run eval:recording [--fixture <name>] [--resolution low|medium|high] [--model <id>] [--confirm]` runs `scripts/eval/run-recording-observation-calibration.ts`. For each fixture it finds the attempt's newest ready session record and lists its windows. Without `--confirm` it stops there and spends nothing. With it, it observes every window with the production prompt and context, 4 at a time, in memory. It writes no annotation rows; usage is ledgered. `--model` takes only a model `GEMINI_MODEL_PRICES` prices. It then scores against the labels and prints:

| Measure | What it answers |
|---|---|
| **Active vs idle agreement**, per labelled minute | Does off-harness work stop reading as idle? This is the one Approach depends on |
| **Activity agreement**, per minute, plus a confusion matrix | Which activities get mixed up (docs vs web research, reviewing vs editing) |
| **Unhooked AI recall and false positives**, matched within ±30 s | Does it see ChatGPT and inline completions, and does it mistake Claude Code for them? |
| **Said-aloud recall** | Are the spoken sentences caught, verbatim? |
| **Cost per 90 min** and **wall time** | Is 11's $0.40–1.20 estimate right? |

`score-recording-calibration.ts` keeps its per-minute activity scoring. It drops decision matching and adds the other four measures. Only `observed` windows are scored. A labelled minute takes the activity of the step that overlaps it most. A minute inside an observed window with no step reads as `idle`, since it was watched and nothing happened. A minute no observed window covers is skipped: that's coverage's problem, not the prompt's. Moments match nearest first, one to one. Pooled figures weight each fixture by its scored minutes or labelled moments, and the targets below are constants the runner prints pass or FAIL against.

#### Targets

These are proposed; confirm them after the first run.

- Active vs idle agreement of at least 90%.
- Activity agreement of at least 70%.
- Unhooked AI recall of at least 80%, with at most one false positive per fixture.

If accuracy falls short, the knobs come in 11's order: medium resolution first, then `gemini-3.1-pro-preview`, and prompt wording last. Each change bumps `RECORDING_OBSERVATION_PROMPT_VERSION` only if it changes the prompt or schema. The measured numbers are written under this section, and into [11, Model and cost](11-recording-observations.md#model-and-cost).

## Schema and enums

All in `src/server/db/schema.ts`, each pgEnum change paired with its TS enum:

| pgEnum | Change |
|---|---|
| `capture_annotation_kind` | + `recording_observation` (TS `CaptureAnnotationKind.RecordingObservation`) |

| Table | Change |
|---|---|
| `capture_annotation` | + `range_start`, `range_end`, `item_key`; the range check; `capture_annotation_model_unique` dropped for the two partial unique indexes; `capture_annotation_rule_unique` gains `item_key` |

The schema comment on `capture_annotation` gains the observation row type. TS-only: `RecordingObservationItem`, and `CaptureModelAnnotationKind` (the two model kinds).

## Migration

Generated. It uses `ADD VALUE` on `capture_annotation_kind`, adds three nullable columns and one check, drops one unique constraint, creates two partial unique indexes, and drops and recreates the rule unique with `item_key`. The check and the index predicates name no enum value, so the migration never uses a value it adds. No hand fix and no rename prompt. Existing rows get nulls, which is what they are.

## After merge

1. `bun run db:generate` from this branch, rebased onto the latest `main`.
2. Merge.
3. `bun run db:migrate`.
4. Set a **paid** `GEMINI_API_KEY` in every environment. A free-tier key hits its daily request cap within one attempt.

Records built before the deploy get no observations until their kind is requested. To request it, send `capture/annotation.requested` `{ sessionRecordId, kind: "recording_observation" }` from the Inngest dashboard.

## Tests

New:

| File | Covers |
|---|---|
| `tests/unit/recording-observations/build-observation-windows.test.ts` | 12 segments in one covered row → `W1`–`W3` of 5, 5 and 2; a gap and a new take each end a window; camera rows ignored; keys are stable across calls |
| `tests/unit/capture-query/get-window.test.ts` | Overlap, not containment; time order; a sub-agent's turns inside their parent; an empty range returns no rows |
| `tests/unit/capture-query/render-capture-rows.test.ts` | Keys on every line; previews capped; whole rows dropped at the budget with `truncated`; the time label is the caller's |
| `tests/unit/capture-annotations/to-observation-rows.test.ts` | Item keys in a fixed order; a step's `subject_key` is its `turnKey`; an `unreadable` window gives one row; a `failed` window gives one row with outcome `failed`; counts |

Updated:

- `normalize-window-observation.test.ts`: decision and notable cases removed; an unknown `turnKey` is nulled and the step kept; ranges and item keys.
- `build-window-observation-request.test.ts`: no `<questions>` block; every enum is still rendered from its values.
- `observe-recording-window.test.ts`: no decision points.
- `score-recording-calibration.test.ts` and `recording-calibration-fixture-schema.test.ts`: the new measures and fields.

Deleted: `render-window-context.test.ts`, `list-recording-observation-moments.test.ts`.

## Done when

- `bun run check` passes after each checkpoint.
- On the dev stack (you run it), a fresh recorded timed attempt:
  - gets a `completed` `recording_observation` run a few minutes after its record is ready, beside its `prompt_intent` run;
  - has one `window` row per window, with every item row inside its window's range;
  - has `item_count` equal to its item rows and `unclear_count` equal to its unreadable plus failed windows;
  - gets no second run when `capture/annotation.requested` is resent.
- A take-home's record gets no run, and the eager trigger logs nothing as failed. Invoking the kind returns `unavailable` with `NoRecording`.
- Forcing one window to fail (with a bad clip) leaves a `failed` window row, and the run still completes.
- Retrying one window's step after a transient error re-observes that window only (seen in the Inngest run's step list).
- A step citing an `E:` key not in its context is stored with a null `subject_key`.
- PR 4's `prompt_intent` runs are unaffected: same rows, same unique behaviour.
- `bun run eval:recording` runs on all three fixtures. Its numbers and cost per 90 minutes are written under [Targets](#targets) and into 11.

## Verified

On the dev stack, 2026-10-05, a seeded own-harness timed attempt (Evalio, about 10.5 minutes, screen recorded) mixing Claude Code prompts, Claude Desktop, a browser and some off-task work:

- A `completed` `recording_observation` run (version 1) beside the record's `prompt_intent` run: 33 items, 0 unclear, over 3 windows (two of 5 segments, one of 1), all `observed`.
- Every item row sits inside its window's range. `item_count` and `unclear_count` match the rows.
- 11 steps cite an `E:` turn key. Claude Desktop and claude.ai showed up as `unhooked_agent` rows, 3 spoken sentences as `said_aloud`, and the off-task stretches as steps. Hand-checked against what was done: right throughout.
- Resending `capture/annotation.requested` started no second run; it stopped at read-or-claim.
- The `prompt_intent` run was unaffected: 5 items, 1 unclear.
- **Cost:** $0.0878 for the run (about 62k input and 11k output tokens over 3 calls), about $0.0084 per footage minute, so **about $0.75 per 90 minutes**. The whole run took 5 min 22 s.
- **Time:** a window takes about 4.5–5 minutes, not 30–60 s. `RECORDING_OBSERVATION_TIMEOUT_MS` bounds only `generateContent`; downloading the clips, uploading them to the Files API and waiting for them to go active come on top.

Not exercised by hand: a forced window failure and a retried window step (both covered by unit tests). The take-home check was skipped because take-home is being removed. Calibration ([Checkpoint 3](#checkpoint-3--calibration)) has not been run: the three scripted fixtures are still to be recorded, so the targets are unconfirmed.

## Docs updated with this PR

- [pr-plan](pr-plan.md): the PR 4b row and section link this doc, and its migration paragraph names the partial indexes.
- [11](11-recording-observations.md): Storage's unique-key sentence, Windows' "writes that window's rows" sentence, the workflow path, Verification's calibration paragraph, and Model and cost once measured.
- [07](07-query-api.md): `renderCaptureRows` takes `bodies`; `getWindow`'s observation lane and turn ranges are marked PR 5.

## Out of scope

- **PR 5:** the observation lane in `getWindow` ("not watched" lines included), turn ranges, patches, ~~the `live` view~~ the copilot's record view (the live view was dropped 2026-10-05, [pr5](pr5-query-api.md#decisions)), `O:` parsing, `resolveEvidence` with Watch links, and the copilot tools.
- **Eval-chain 06 and 11:** the incident check, and Approach reading observations once the [targets](#targets) are met.
- Camera footage, follow-up scopes, and any per-window or session summary ([11, Not in this cut](11-recording-observations.md#not-in-this-cut)).
- The workbench.
