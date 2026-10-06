# PR 5 — Query API + copilot tools

`feat(capture): query API and copilot tools over the capture layers`

Part of [pr-plan](pr-plan.md). Builds the rest of [07](07-query-api.md): the copilot's record view, `listTurns`, `listChanges`, `searchCapture`, `getWindow`'s turn ranges and observation lane, paging, `resolveEvidence`, and the copilot tools that read them. PR 4b already shipped the record view, `getWindow` over a time range, and `renderCaptureRows`. Checked against `main` @ `f8b81f0a` (PR 4b merged).

After this PR, the copilot answers questions about a submitted attempt from its session record: the L1 rows it froze, with L3's intent labels and recording observations. It finds what matters with `list_turns`, `list_changes` or `search_activity`, then reads only that with `get_window` or `resolve_evidence`, and cites `S:`, `E:`, `D:`, `R:` and `O:` keys. While an attempt is in progress, every tool that reads the candidate's session says so instead of answering, the old ones included. The workspace MCP server gets the same tools. **Nothing else switches.** Evals, the judges' citation check, the eval report, the answer board and every page still read today's tables, and today's copilot tools stay registered until PR 6 deletes them ([Out of scope](#out-of-scope)).

**Status: merged to `main` via #197 (`cbd8c0d6`).** The [dev-stack checks](#done-when) are still owed. [As built](#as-built) lists where the code differs from the plan below.

## Decisions

| Decision | Detail |
|---|---|
| **Four checkpoints, one PR** | One branch and one merge, reviewed as four commit groups that each pass `bun run check`: [1, the copilot's record view](#checkpoint-1--the-copilots-record-view), [2, the pure read functions](#checkpoint-2--the-pure-read-functions), [3, evidence keys and `resolveEvidence`](#checkpoint-3--evidence-keys-and-resolveevidence), [4, the copilot and MCP tools](#checkpoint-4--copilot-and-mcp-tools) |
| **The copilot answers only about submitted attempts** | Decided 2026-10-05. Every tool that reads a candidate's session reads the newest `ready` session record of an attempt whose status is in `ASSESSMENT_COLLECTED_STATUSES` (`submitted`, `completed`), with the newest `completed` run of each model kind on it. There's no live view. While the attempt is in progress those tools say so, including the three old ones that stay until PR 6. 07's `live` source is dropped ([07](07-query-api.md#one-implementation-one-source)) |
| **Four tools change in place, three are added, three stay** | `get_assessment_overview`, `list_agent_sessions`, `search_activity` and `resolve_evidence` keep their names, which stored threads label calls by, and switch to the capture layers. `list_turns`, `get_window` and `list_changes` are new. `list_prompts`, `get_transcript_window` and `list_terminal_commands` stay as they are until PR 6 deletes them. Registering two tools under one name isn't possible, so "beside them" in the pr-plan can only mean this |
| **A submitted attempt without a record says so** | An attempt that predates capture, or whose record isn't ready yet, gets `{ kind: "unavailable", reason }` from every capture-backed tool, never an empty list. A record is ready about 15 minutes after submission, once the build has waited out the ingest grace and the recording stamp. `search_activity` and `resolve_evidence` fall back to today's behaviour for such attempts until PR 6, so they keep working on old data until the purge |
| **`resolveEvidence` reads one view** | It resolves keys against whichever view it's given. The copilot gives it the attempt's newest record. Resolving against the record a run pinned, with a "live now differs" flag ([06](06-insight-lineage.md#citations-resolve-against-the-record)), lands in PR 6 with its first reader, the judges. PR 4's rule: readers land with their first caller |
| **Every LLM-facing result fits its budget whole** | Windows, lists and search hits are dropped whole at the budget, with a cursor where paging makes sense. Budgets count the JSON-escaped length, since `executeTool` sends results through `JSON.stringify` and `truncateToolResult` would otherwise cut a row in half |
| **Expected failures are `AppError`s** | A bad cursor, an unknown turn key, too many keys or an attempt still in progress throws a typed error extending `AppError`, so `executeTool` hands the model a message it can act on. Anything else fails the turn, as today |

## Corrections to 07, 08 and the pr-plan

Places where the code, or a closer look, differs from 07, 08 or the pr-plan. For this build, these win.

- **There is no `live` view source.** 07 gave the copilot a live view of the scope's L1. Decided 2026-10-05: the copilot answers only about submitted attempts, so it reads the newest ready record through PR 4b's record arm of `loadCaptureView`, unchanged ([1.1](#11-loadlatestcaptureview)). `CaptureView` keeps its `meta` and `sources`. 07 already says this.
- **Types and enums live in `capture-query` files, not `capture.ts`.** 07's Files table puts `CaptureView` and the filter types in `src/lib/types/capture.ts`. PR 4b put them in `src/lib/types/capture-query.ts` and `src/lib/enums/capture-query.ts`, and this PR adds to those. `CaptureRowSet` names its sessions `sessions`, not `agentSessions`.
- **`include.patches` is a render option, not a `getWindow` option.** `getWindow` returns rows, and a code change row already names its patch by `patchSha256`. Whether the patch text appears is up to the body load and the renderer. `getWindow`'s only include flag is `observations` ([2.4](#24-getwindow-turn-ranges-the-observation-lane-and-paging)).
- **The observation lane needs an opt-in, or the recording labeller breaks.** The labeller builds its context with `getWindow` over a view loaded with no runs. If observations and "not watched" lines were always on, every window it observes would tell the model "not watched". `getWindow` takes `include: { observations }`, and the labeller passes `false`.
- **`renderCaptureRows` has no cursor.** PR 4b's renderer returns `keptRowCount` and an "(N later rows omitted)" note. 07's paging needs the position of the first dropped row, so the renderer returns `nextCursor` ([2.5](#25-paging-and-budgets)).
- **`listTurns`' `outcome` has five values, not three.** `AgentTurnOutcome` is `completed`, `interrupted`, `failed`, `blocked` and `open`. The filter takes any of them.
- **There is no plan-mode column.** "Started in plan mode" is `permissionMode = plan`. "Exited plan mode with a plan" is `planSha256 is not null`.
- **Prompt previews need bodies.** 07's list items carry "the prompt clipped to 300 chars", but L1 turns hold `promptSha256`. The list functions return hashes, and the tool loads just that page's bodies with `loadCaptureBodies` before shaping the result, as `getWindow`'s caller already does.
- **`searchCapture` needs bodies too, and of every turn.** Prompts, replies and plans are bodies. The search tool loads the bodies of every turn in the scope, which is the same size as the view (open question 1 of 07 covers both).
- **"A Watch link" is a time, not an href.** The Recording sheet opens at `?section=recording&at=<iso>` on the org's assessment page (`ASSESSMENT_RECORDING_AT_PARAM`), and only the UI knows the org slug and builds that URL (`use-assessment-detail-url-state.ts`). `resolveEvidence` returns `watchAt` (the observation's start), or `null` once footage is purged. The copilot's summary says "watch at <time>"; PR 6's citation chips build the href.
- **The workspace MCP doesn't pick the tools up unchanged.** `buildWorkspaceMcpServer` keeps only tools named in `WORKSPACE_MCP_TOOL_DESCRIPTIONS`, typed by the `WorkspaceMcpToolName` allowlist. New tools need an entry in both, and in `WORKSPACE_MCP_CANDIDATE_TEXT_TOOLS`, or the MCP drops them silently. The same goes for 08's "picks the tools up unchanged".
- **The copilot's citation rule names only old keys.** `SYSTEM_PROMPT_RULES` rule 8 says "the key(s) it rests on (E:, M:, C:)". It gains `S:`, `D:`, `R:` and `O:`, and the tool section gains the find-then-read pattern.
- **`COPILOT_LIST_LIMIT_*` can't move.** 07 moves the copilot list limits to `capture.ts`, but `build-workspace-tools.ts` uses them for workspace lists too. They stay, and `CAPTURE_QUERY_LIST_LIMIT_DEFAULT` and `_MAX` are added beside them. `COPILOT_TRANSCRIPT_WINDOW_MAX_ROWS` stays until PR 6 with `get_transcript_window`. `COPILOT_RESOLVE_EVIDENCE_MAX_KEYS` becomes `CAPTURE_QUERY_MAX_KEYS` now, since `resolve_evidence` switches in this PR.
- **The view can't tell "no run" from "a run that labelled nothing".** `CaptureView` carried annotation rows, not runs, so a completed run with zero rows looked like no run, which breaks both `no_intent_labels` and `no_observation_run`. `CaptureViewSource.annotationRunIds` became `annotationRuns: { id, kind }[]`, and `loadCaptureView` copies them onto a new `CaptureView.annotationRuns`. The labeller passes `[]`.
- **The check-output line would change the labeller's prompt.** The renderer takes `include: { patches, checkOutput }`, not `includePatches`. The copilot passes `{ patches: input.includePatches, checkOutput: true }`; the labeller passes both off, so its context is byte-identical to PR 4b's. `listCaptureWindowBodyHashes` takes the same `include`.
- **Row placement and row lines were file-local.** `resolveCaptureKeys` reuses both, so `toWindowRows` moved out of `get-window.ts` into `list-capture-window-rows.ts`, and `toRowLines` out of `render-capture-rows.ts` into `to-capture-row-lines.ts`. `KIND_ORDER` became `CAPTURE_WINDOW_ROW_KIND_ORDER` in `constants/capture.ts`, since cursors and the renderer rank by it too.
- **Stored observation values had no schema.** `recordingObservationValueSchema` (a discriminated union on `item`) and `captureObservationIdSchema` (`z.uuid()`, for `O:` parsing) were added to `schemas.ts`. The hand-written types in `types/capture.ts` stay.
- **The system prompt has no tool section.** `SYSTEM_PROMPT_RULES` is one numbered list, so the find-then-read sentence, "not watched" and the in-progress rule are rules 18, 19 and 20.
- **`parseEvalEvidenceKey` is left alone.** The judges, `verifyEvidenceKeyCitations` and `classifyEvidenceKey` all parse with it, and none of them switch until PR 6. Capture keys get their own parser ([3.1](#31-one-key-module)). PR 6 merges the two when the old `E:`, `M:` and `O:<n>.<n>` keys go.

## Scope

### Checkpoint 1 — The copilot's record view

The copilot reads a record, never live L1, so this checkpoint only picks *which* record and runs to read. PR 4b's record arm of `loadCaptureView` does the loading. Its query is unchanged; it now takes the runs as `annotationRuns` and returns them on the view ([Corrections](#corrections-to-07-08-and-the-pr-plan)).

#### 1.1 `loadLatestCaptureView`

`loadLatestCaptureView({ assessmentId, database? })` in `src/server/services/capture-query/load-latest-capture-view.ts`, returning `CaptureQueryResult<CaptureView>` ([1.2](#12-unavailable-answers)):

1. **The scope:** the `assessment` `capture_scope` with that `assessment_id` (unique). With no row, the answer is `unavailable` / `no_capture_scope`.
2. **The record:** the scope's newest `ready` `session_record`, by `built_at` desc. With none, the answer is `unavailable` / `record_not_ready`. That covers three cases:
   - a record still building, about 15 minutes after submission;
   - a failed build;
   - an attempt submitted before PR 4, which never got one.
3. **The model runs:** for each `CaptureModelAnnotationKind`, the newest `completed` `capture_annotation_run` on that record. One plain select of the record's completed runs by `completed_at` desc; the first row of each kind is kept in JS. A record has a handful of runs, and `DISTINCT ON` buys nothing. A kind with no completed run yet is left out: the view has none of its labels, and a filter on them says so ([2.2](#22-listturns)).
4. **The view:** `loadCaptureView({ kind: Record, sessionRecordId, annotationRuns })`.

There's no transaction. A ready record and a completed run's rows never change, so reads a moment apart can't disagree. A run that completes after step 3 is seen on the copilot's next turn.

It doesn't check the attempt's status. Only a submitted or collected attempt gets a record. The copilot checks status first anyway, so an attempt in progress gets the clearer answer ([4.1](#41-wiring)).

#### 1.2 Unavailable answers

`src/lib/enums/capture-query.ts`:

- `CaptureQueryResultKind`: `available`, `unavailable`.
- `CaptureQueryUnavailableReason`:
  - `not_submitted`: the attempt is still in progress;
  - `no_capture_scope`: the attempt predates capture;
  - `record_not_ready`: the attempt is submitted but has no ready session record;
  - `no_intent_labels`: a filter on intent, with no `prompt_intent` run in the view.

`CAPTURE_QUERY_UNAVAILABLE_SENTENCES: Record<CaptureQueryUnavailableReason, string>` in `src/lib/constants/capture.ts` holds the model-readable sentence for each. `record_not_ready`'s sentence says a record is built about 15 minutes after submission, so the copilot can tell the recruiter to come back.

The types file gets:

- `CaptureQueryUnavailable = { kind: Unavailable; reason; sentence }`;
- `CaptureQueryResult<Value> = { kind: Available; value: Value } | CaptureQueryUnavailable`.

`loadLatestCaptureView` produces `no_capture_scope` and `record_not_ready`. `listTurns` produces `no_intent_labels` ([2.2](#22-listturns)). `not_submitted` comes from the copilot's gate ([4.1](#41-wiring)).

### Checkpoint 2 — The pure read functions

All in `src/lib/helpers/capture-query/`, one function per file, pure, over a `CaptureView`. The fixture in `_capture-view-fixtures.ts` grows to cover them: a sub-agent; a plan-mode turn; a turn that replies "done" followed by a candidate `bun test` that exits 1; human edits to an agent-written file; a `prompt_intent` run; and a `recording_observation` run with one observed window, one unreadable window and a recording gap.

#### 2.1 Shared pieces

- **`matches-capture-path.ts`**: `matchesCapturePath({ path, query })`. An exact match, or a directory prefix: a query `src/lib` matches `src/lib/a.ts` but not `src/library.ts`, and a trailing slash is optional. Both `listTurns` and `listChanges` use it.
- **`list-turn-intents.ts`**: `listTurnIntents(view)` returns `ReadonlyMap<turnId, PromptIntentLabel>` from the view's `prompt_intent` rows (subject `E:<turnId>`), or `null` when the view has no `prompt_intent` run. `null` vs an empty map is the "unavailable" vs "none" distinction.
- **`list-observation-items.ts`**: `listObservationItems(view)` narrows the view's `recording_observation` rows, which are stored rows with jsonb values, to typed `CaptureObservationItem`s: `{ id, item, rangeStart, rangeEnd, itemKey, subjectKey, quote, value }`, discriminated on `item`. A row whose value doesn't parse is dropped and counted, never thrown, so one odd row can't take down a copilot answer.
- **`capture-query-cursor.ts`**: `toCaptureQueryCursor` and `parseCaptureQueryCursor`. A cursor is the sort position of the first row not returned: `<startedAtMs>.<kindRank>.<id>`. Parsing a malformed cursor throws `CaptureQueryCursorInvalidError` (an `AppError`). A position-based cursor stays correct when a newer record replaces the one an earlier call read, say after a projector fix rebuilds it: rows already returned are never repeated, and none at or after the cursor are skipped.
- **`count-leading-fitting.ts`**: today's file-local `countLeadingFitting` in `render-capture-rows.ts`, moved and exported, so lists use it too. It now counts each block's JSON-escaped length (`JSON.stringify(block).length - 2`) plus its newline. The escaped length is never shorter than the raw length, so the recording labeller, which sends raw text, just gets a slightly conservative budget.

#### 2.2 `listTurns`

`listTurns({ view, filter, cursor, limit })` → `CaptureQueryResult<CaptureTurnPage>`. Turns, top-level and sub-agent, by start, then id.

The filter is `CaptureTurnFilter`. Every field is nullable, and set fields combine with AND:

| Field | Type | Matches turns |
|---|---|---|
| `agentSessionKey` | `S:<sessionId>` | In that session. A key that names no session in the view throws `CaptureQueryKeyNotFoundError` |
| `from`, `to` | `Date` | Overlapping the range. An open turn ends at its start, as in `getWindow` |
| `outcomes` | `AgentTurnOutcome[]` | With one of the outcomes |
| `intents` | `PromptIntent[]` | Whose label is one of them. If `listTurnIntents` returns `null`, the result is `unavailable` / `no_intent_labels` |
| `pathTouched` | `string` | With a span whose `targetPaths` match, or a `code_change` with `turnId` = the turn whose path matches |
| `planMode` | `boolean` | `true`: `permissionMode = plan` or `planSha256 is not null`. `false`: neither |
| `verification` | `CaptureTurnVerification` | `none`: no span with a `verificationCategory`. `failed`: at least one such span has outcome `failed`. `passed`: some such spans, none failed |
| `failedVerificationAfter` | `boolean` | `true`: between the turn's end and the next turn's start *in the same session* (or the view's last row, if no turn follows), there's a failed check by anyone. That's a span with a `verificationCategory` and outcome `failed`, or a `terminal_command` human action with a `verificationCategory` and a non-zero `exitCode`. An open turn never matches |

`CaptureTurnVerification` (`none`, `passed`, `failed`) is a new TS-only enum in `capture-query.ts`.

Each item is a `CaptureTurnListItem`:

- `key` (`E:`), `sessionKey` (`S:`), and `parentTurnKey`: the turn that launched its sub-agent, or null.
- `startedAt`, `endedAt`, `outcome`.
- `intent` (`PromptIntentLabel | null`), and `planMode`.
- `promptSha256`.
- `counts`: spans; changes landed (`applied`, `modified`); changes rejected; checks run; checks failed.

The page is `{ items, nextCursor, totalCount }`, where `totalCount` is the number of matches before paging. `limit` is clamped to `CAPTURE_QUERY_LIST_LIMIT_MAX` (50) and defaults to `CAPTURE_QUERY_LIST_LIMIT_DEFAULT` (20). The budget is applied by the caller ([2.5](#25-paging-and-budgets)).

#### 2.3 `listChanges`

`listChanges({ view, path, cursor, limit })` → `CaptureChangePage`. Every `code_change` whose path matches (`matchesCapturePath`), oldest first, by `proposedAt ?? resolvedAt`, then id. A change with neither time sorts last, as the freeze sorts it.

Each `CaptureChangeListItem` has:

- `key` (`D:`) and `path`;
- `origin`, `attributionBasis`, `status`;
- `linesAdded`, `linesRemoved`;
- retention: `keptLines`, `rewrittenLines`, `revertedLines`;
- `proposedAt`, `resolvedAt`;
- `turnKey` (`E:` or null) and that turn's `promptSha256`, for the preview.

There is no `unavailable` arm: a change history needs no label.

#### 2.4 `getWindow`: turn ranges, the observation lane and paging

`getWindow({ view, range, include, cursor })`. It still returns `CaptureWindowRow[]`, ordered as today, starting at `cursor` when one is given. The budget is the renderer's job.

**Turn ranges.** `CaptureWindowRangeKind` gains `Turns`, and `CaptureWindowRange = CaptureTimeRange | CaptureTurnRange`, where `CaptureTurnRange = { kind: Turns; fromTurnKey; toTurnKey }`. A turn range becomes the time range from the first turn's start to the last turn's end, or its start if it's still open, and then runs as a time range. An unknown key throws `CaptureQueryKeyNotFoundError`. A `to` turn that starts before the `from` turn throws `CaptureQueryRangeInvalidError`.

**The observation lane**, when `include.observations` is true. `CaptureWindowRowKind` gains four values, and `CaptureWindowRow` gains their arms:

| Kind | Row | Depth |
|---|---|---|
| `observation_step` | A `step` item: app, activity, description; its `subjectKey` if it names a turn | 0 |
| `observation_unhooked_agent` | An `unhooked_agent` item: tool, description | 0 |
| `observation_said_aloud` | A `said_aloud` item: the quote | 0 |
| `not_watched` | A stretch of the range no `observed` window covers, with its `CaptureNotWatchedReason` | 0 |

Rows are placed by `rangeStart`/`rangeEnd`, overlap as for L1 rows. Window rows (`item = window`) aren't returned as rows. Instead they decide the `not_watched` stretches:

- The range minus the union of `observed` windows is cut into maximal stretches. Each stretch becomes one row. A stretch covered by an `unreadable` or `failed` window says so; any other stretch is `not_covered`.
- If the view has no `recording_observation` run at all, the whole range is one `not_watched` row with reason `no_observation_run`.
- Stretches shorter than `CAPTURE_QUERY_NOT_WATCHED_MIN_MS` (30 s) are dropped. Windows meet at segment boundaries, and a sliver between two observed windows isn't news.

`CaptureNotWatchedReason` is a new TS-only enum: `no_observation_run`, `window_unreadable`, `window_failed`, `not_covered`.

`KIND_ORDER` puts `not_watched` first (at one instant, the reader learns the stretch wasn't watched before reading it), then L1 kinds as today, then observation steps, unhooked moments and quotes.

**Paging.** Rows before `cursor`'s position are skipped. Positions use `KIND_ORDER` as the rank, so a cursor from one call places exactly against the next.

**The labeller** (`observe-recording-observation-window.ts`) passes `include: { observations: false }` and `cursor: null`. Its context is unchanged.

**A single turn.** `toTurnKey` may be null, meaning the same turn as `fromTurnKey`.

#### 2.5 Paging and budgets

`renderCaptureRows({ rows, bodies, budgetChars, toTimeLabel, include, intents })`, where `include` is `{ patches, checkOutput }` and `intents` is `listTurnIntents(view)`:

- It returns `{ text, truncated, keptRowCount, nextCursor }`. `nextCursor` is the position of the first dropped row, or null.
- **Observation lines**, keyed `O:<id>`:
  - `screen step <app> · <activity> "<description>"`, with `(re E:<id>)` when the step names a turn;
  - `screen AI outside the harness: <tool> "<description>"`;
  - `said aloud "<quote>"`.
- **Not watched:** `not watched (<reason sentence>)`, with no key, since there's nothing to cite.
- **Intent:** a turn's first line gains `[intent: <intent>]` when the view has its label.
- **Checks:** with `include.checkOutput`, a span with a `verificationCategory` and an `outputTail` gains one indented `output "<tail>"` line, clipped to `CAPTURE_QUERY_PREVIEW_CHARS`. 07 promised "its output tail", and the row had nowhere to show it.
- **Patches:** with `include.patches`, a code change gains its patch below its line, from `patchSha256`. A patch is the one thing clipped instead of dropped. It gets what's left of the budget after the rows before it, minus the rest of the row and the omission note, and ends `(patch clipped)`. A change whose `patchTruncated` is set already says `(patch truncated at capture)`.
- The omission note becomes `(N later rows omitted; page with the cursor)` when `nextCursor` is set.

`listCaptureWindowBodyHashes({ rows, include })` adds patch hashes when `include.patches` is set.

Constants added to `src/lib/constants/capture.ts`:

| Constant | Value | Bounds |
|---|---|---|
| `CAPTURE_QUERY_LIST_LIMIT_DEFAULT`, `_MAX` | 20, 50 | Items per list page |
| `CAPTURE_QUERY_SEARCH_LIMIT_DEFAULT`, `_MAX` | 20, 50 | Hits per search |
| `CAPTURE_QUERY_MAX_KEYS` | 20 | Keys per resolve (was `COPILOT_RESOLVE_EVIDENCE_MAX_KEYS`) |
| `CAPTURE_QUERY_SNIPPET_CHARS` | 160 | A search hit's snippet around the match |
| `CAPTURE_QUERY_NOT_WATCHED_MIN_MS` | 30,000 | The shortest stretch reported as not watched |

`CAPTURE_QUERY_PREVIEW_CHARS` (300) and `CAPTURE_QUERY_WINDOW_MAX_ROWS` (60) are already there.

Lists aren't rendered as text. They're JSON items, so the tool fits them with `fitCaptureQueryPage` (`src/lib/helpers/capture-query/fit-capture-query-page.ts`), which adds up each item's `JSON.stringify` length directly, since a nested item's escaped cost isn't a block's, and sets `nextCursor` to the first item it drops. Search hits go through it too, with no cursors, so a dropped hit only sets `truncated`. `COPILOT_TOOL_RESULT_MAX_CHARS` (12,000) is the outer cap. Each tool's budget is that, minus `COPILOT_RESULT_ENVELOPE_CHARS` (600, new in `src/lib/constants/copilot.ts`) for the other fields of its result. So `truncateToolResult` never fires on a capture tool.

#### 2.6 `searchCapture`

`searchCapture({ view, bodies, query, limit })` → `CaptureSearchResults { hits, truncated }`. Case-insensitive substring search, with the query trimmed and at most `COPILOT_SEARCH_QUERY_MAX_CHARS` long, over:

| `CaptureSearchField` | Text | Key |
|---|---|---|
| `prompt`, `reply`, `plan` | The turn's bodies | `E:` turn |
| `agent_command` | A `ToolCall` span with `toolName = "Bash"`: `detail.input.command`, when it's a string | `E:` span |
| `terminal_command` | A `terminal_command` human action's `command` | `E:` action |
| `commit_message` | A capture commit's `message` | `C:<sha>` |
| `screen_step`, `screen_ai`, `said_aloud` | An observation step's or unhooked moment's `description`, or a quote | `O:` |

Each hit is `{ key, field, at, snippet }`. The snippet is `CAPTURE_QUERY_SNIPPET_CHARS` of text centred on the first match, with `…` where it was cut. Hits are ordered by time, then field, and stop at `limit`. `truncated` says more matched. There's no cursor: a recruiter narrows the query instead. `CaptureSearchField` is a new TS-only enum.

A body missing from `bodies` is skipped, not matched, as "text unavailable" is in a window.

### Checkpoint 3 — Evidence keys and `resolveEvidence`

#### 3.1 One key module

`src/lib/helpers/capture-query/capture-evidence-key.ts` replaces `src/lib/helpers/capture/to-capture-evidence-key.ts`:

- `CaptureEvidenceKeyKind` (TS-only enum in `capture-query.ts`): `session` (`S:`), `event` (`E:`, a turn, span or human action), `change` (`D:`), `media` (`R:`), `observation` (`O:`).
- `toCaptureKey({ kind, id })` and `parseCaptureKey(key): CaptureEvidenceRef | null`. `O:` parses only when the body is a UUID, so a retired `O:<n>.<n>` key comes back null and falls through to the old resolver.
- `toCaptureWindowRowKey` and `write-annotation-run.ts` (today's two callers of `toCaptureEvidenceKey`) call `toCaptureKey`, and the old file is deleted. `C:<sha>` keeps the reasoning-key spelling.

#### 3.2 Resolving capture keys, purely

`findCaptureKeyRows({ view, refs })` (`find-capture-key-rows.ts`) builds the view's window rows once, with observations, and maps each requested key to its row. `resolveCaptureKeys({ view, refs, rows, bodies })` in `src/lib/helpers/capture-query/resolve-capture-keys.ts` then resolves each ref:

| Ref | Found in | Resolution |
|---|---|---|
| `S:` | `rows.sessions` | Provider, sub-agent type, parent turn key, turn count, start and end |
| `E:` | `rows.turns`, then `spans`, then `humanActions` | Turn: prompt preview, outcome, start. Span: its window line. Action: its window line |
| `D:` | `rows.codeChanges` | Its window line, plus the turn key |
| `R:` | `rows.mediaCoverage` | Stream, covered or gap, and its range |
| `O:` | `listObservationItems(view)`, and the window rows | Item kind, its line as rendered, range |

Each resolution is a `CaptureEvidenceResolution`, discriminated on `CaptureEvidenceResolutionKind`, with `foundIn: CaptureViewSourceKind`. An unfound ref is `{ kind: Missing, key }`. The lines reuse `renderCaptureRows`' row text, so a key reads the same in a window and in a resolve.

#### 3.3 `resolveEvidence`

`resolveEvidence({ view, keys, database? })` in `src/server/services/capture-query/resolve-evidence.ts`. It throws `CaptureQueryTooManyKeysError` past `CAPTURE_QUERY_MAX_KEYS`, then:

1. Parses each key with `parseCaptureKey`.
2. Loads the bodies its turn refs need (`loadCaptureBodies`), and resolves capture refs with `resolveCaptureKeys`.
3. For any `O:` that resolved, reads the live recording stamp once (`readRecordingEvalStamp`). If the footage has been deleted, `watchAt` is null; otherwise it's the item's `rangeStart`.
4. Sends everything else to `resolveAssessmentEvidence({ assessmentId: view.meta.assessmentId, keys })`: `C:`, `P:`, `T:`, old `M:` and `O:<n>.<n>`, and any `E:` the view didn't have. `E:` is one prefix for both generations, and an L1 row id never equals an `assessment_session_event` id (both are random UUIDs), so a key resolves in at most one place.
5. Returns one `ResolvedEvidence` per key, in the order asked: `{ kind: Capture; resolution } | { kind: Legacy; resolution: AssessmentEvidenceResolution }`.

The `Legacy` arm and step 4's fallback are deleted in PR 6, when C/P/T lookups move into this file and the old one goes.

`summarizeResolvedEvidence(resolved)` in `src/lib/helpers/capture-query/summarize-resolved-evidence.ts` turns one into `CopilotEvidenceResolution { key, found, summary }`. It delegates the legacy arm to `summarizeAssessmentEvidence`, and adds ` · watch at <ISO time>` to an observation with a `watchAt`.

### Checkpoint 4 — Copilot and MCP tools

#### 4.1 Wiring

In `src/server/services/copilot/build-assessment-tools.ts`:

- **The submitted gate.** `requireCollectedScope(scope)` goes in `src/server/services/copilot/helpers.ts`, beside `requireBehavioralScope`. When `scope.status` isn't in `ASSESSMENT_COLLECTED_STATUSES`, it throws `CopilotToolUnavailableError` with the `not_submitted` sentence. `requireBehavioral` calls it after `requireBehavioralScope`, so one place gates every tool that reads the candidate's session:
  - the three new tools;
  - the four that change;
  - `list_prompts`, `get_transcript_window` and `list_terminal_commands`, which read today's tables until PR 6.

  `get_assessment_overview`, `list_commits` and `get_pull_requests` stay ungated, because they read the assessment and its repository, not the session. Until the attempt is submitted, the overview's `capture` block is `unavailable` / `not_submitted`. Without behavioral disclosure (V1) it is `null`, as `workbenchMetrics` is, and the record isn't loaded.
- **One record view per assessment per build.** `const views = new Map<string, Promise<CaptureQueryResult<CaptureView>>>()` inside `buildAssessmentTools`. The copilot builds tools per turn (`run-copilot-turn.ts`), and the MCP server builds them per request (`buildWorkspaceMcpServer`). So a ten-call turn loads the record once, and the next turn picks up a record or label run that finished in between.
- **`requireCaptureView(assessmentId)`.** It runs `requireBehavioral`, then the memoised `loadLatestCaptureView` ([1.1](#11-loadlatestcaptureview)).
- Time labels are the wall clock in UTC, `HH:MM:SS`. Each window result carries the date of its first row, so the model can name the day.

#### 4.2 The tools

| Tool | Input schema (`src/lib/schemas.ts`) | Does | Result |
|---|---|---|---|
| `get_assessment_overview` | `copilotAssessmentInputSchema` (unchanged) | As today, plus a `capture` block from the record view: the record's L1 counts (sessions, sub-agents, turns, landed and rejected changes, human actions, commits); streams with source, capabilities and whether the record caught them up (`projectedEventCount = eventCount`); the frozen rule metrics by name; and whether `prompt_intent` and `recording_observation` labels exist. With a record, `counts.prompts` and `counts.agentSessions` come from it | `CopilotOverview` with `capture: CopilotCaptureOverview \| CaptureQueryUnavailable \| null` (null on V1). `workbenchMetrics` stays until PR 6 drops its table |
| `list_agent_sessions` | `copilotAssessmentInputSchema` | The record's sessions with `S:` keys, provider, sub-agent type, parent turn key, turn count, tokens and times | `{ sessions: CopilotCaptureSession[] \| CaptureQueryUnavailable, transcriptSessions }`. `transcriptSessions` is today's list, kept only because `get_transcript_window` takes its ids. Both go in PR 6 |
| `list_turns` | `listTurnsInputSchema`: assessment, the [2.2](#22-listturns) filter fields as nullable, `cursor`, `limit` | `listTurns`, then that page's prompt bodies | Items with `promptPreview` (clipped to `CAPTURE_QUERY_PREVIEW_CHARS`) in place of the hash, `nextCursor`, `totalCount`; or unavailable |
| `get_window` | `getWindowInputSchema`: assessment; `fromTurnKey`, `toTurnKey`, `from`, `to`, all nullable, with `fromTurnKey` (and optionally `toTurnKey`) or both `from` and `to`, never both (a `refine`); `includePatches`; `cursor` | `getWindow` with observations on, then its bodies, then `renderCaptureRows` | `{ date, text, truncated, nextCursor }`; or unavailable |
| `list_changes` | `listChangesInputSchema`: assessment, `path`, `cursor`, `limit` | `listChanges`, then that page's prompt bodies | Items with `promptPreview`, `nextCursor`, `totalCount`; or unavailable |
| `search_activity` | `searchActivityInputSchema` (unchanged) | With a ready record: `searchCapture` over every turn's bodies. Without one (no capture scope, or no ready record yet): today's search | `CopilotSearchResults`, whose hits gain `field` and `at` (null on today's search), plus `truncated`. Screen and said-aloud hits get a new `CopilotSearchHitKind.Recording` |
| `resolve_evidence` | `resolveEvidenceInputSchema`, max `CAPTURE_QUERY_MAX_KEYS` | With a ready record: `resolveEvidence` over the record view. Without one: today's `resolveAssessmentEvidence` | `CopilotEvidenceResolution[]` |

`get_window` uses flat nullable fields and a refine, not a top-level union, matching today's flat tool schemas: a tool's parameters must be one JSON Schema object. In zod v4 a refined object is still a `ZodObject`, so the MCP's nullable-key fill keeps working. `from` and `to` (here and on `list_turns`) are plain strings that the tool parses, throwing `CaptureQueryRangeInvalidError` on a bad time; `z.iso.datetime()` would put a long regex in every strict tool schema.

`list_prompts`, `get_transcript_window` and `list_terminal_commands` are unchanged apart from the submitted gate ([4.1](#41-wiring)). Their descriptions gain one sentence: "Prefer list_turns / get_window / search_activity; this reads the older workbench record and is going away." Without it, a model might find the old tool first and quote `E:<session event>` keys the new tools can't page from.

**Descriptions** teach the pattern in one line each, as [07](07-query-api.md#copilot-tools) says. For example, `list_turns`: "Find prompts by filter (session, time, outcome, intent, path touched, plan mode, checks, a failed check after the agent finished). Read one with get_window." `get_window`: "Read everything between two turns or two times: prompts, replies, tool calls, file changes, the candidate's commands, commits, and what the screen recording shows, each with its citation key. Use a cursor to read on."

#### 4.3 Enums, labels, MCP, prompt

- `CopilotToolName` gains `ListTurns = "list_turns"`, `GetWindow = "get_window"`, `ListChanges = "list_changes"`.
- `COPILOT_TOOL_LABELS` (Find turns, Read a window, List file changes), `COPILOT_TOOL_EFFECT` (`Read` for all three) and `COPILOT_TOOL_ENTITY_ARG` (`assessmentId`) get entries. They're exhaustive records, so `tsc` points at each one.
- **Workspace MCP:**
  - `WorkspaceMcpToolName` gains the three names.
  - `WORKSPACE_MCP_TOOL_DESCRIPTIONS` gains their descriptions, and the four tools that changed get theirs reworded.
  - `WORKSPACE_MCP_CANDIDATE_TEXT_TOOLS` gains all three, since they return candidate text.
  - `EVIDENCE_TOOL_SECTION` in `shape-workspace-mcp-result.ts` covers them.
- **System prompt** (`build-copilot-messages.ts`):
  - Rule 8 becomes "(S:, E:, D:, R:, O:, C:, P:, T:; M: on older attempts)".
  - Rule 18 is the find-then-read sentence: "To answer what a candidate did, find it with list_turns, list_changes or search_activity, then read it with get_window or resolve_evidence. An `unavailable` answer means the record can't show it; say so, never that it didn't happen."
  - Rule 19: "not watched" is not idle.
  - Rule 20, for an attempt in progress: "If a tool says the attempt is still in progress, say you can answer once it's submitted. Don't piece its activity together from the overview."

#### 4.4 Errors the model sees

The new errors are `AppError`s in `src/lib/errors/capture.ts`. Each passes a string code to `AppError`, as that file's errors already do. `executeTool` returns them as tool errors, and the model can retry:

- `CaptureQueryCursorInvalidError`;
- `CaptureQueryKeyNotFoundError` (an `S:` or turn key not in this attempt);
- `CaptureQueryRangeInvalidError`;
- `CaptureQueryTooManyKeysError`.

An attempt in progress reaches the model as today's `CopilotToolUnavailableError`, with the `not_submitted` sentence ([4.1](#41-wiring)). A follow-up scope can't reach it: `loadLatestCaptureView` looks up the `assessment` scope only.

## Schema and enums

**No database change.** Every enum added is TS-only.

| Enum (`src/lib/enums/`) | Change |
|---|---|
| `capture-query.ts` `CaptureWindowRangeKind` | + `Turns` |
| `capture-query.ts` `CaptureWindowRowKind` | + `ObservationStep`, `ObservationUnhookedAgent`, `ObservationSaidAloud`, `NotWatched` |
| `capture-query.ts` (new) | `CaptureQueryResultKind`, `CaptureQueryUnavailableReason`, `CaptureTurnVerification`, `CaptureNotWatchedReason`, `CaptureSearchField`, `CaptureEvidenceKeyKind`, `CaptureEvidenceResolutionKind`, `ResolvedEvidenceKind` |
| `copilot.ts` `CopilotToolName` | + `ListTurns`, `GetWindow`, `ListChanges` |

## Migration

None.

## After merge

Nothing to run. The copilot reads the new tools on its next turn. An attempt in progress gets "still in progress" from every session tool, the old ones included. A submitted attempt without a ready record gets `unavailable` from the new tools, and today's answers from `search_activity` and `resolve_evidence`.

## Tests

New, in `tests/unit/capture-query/`:

| File | Covers |
|---|---|
| `list-turns.test.ts` | Each filter alone and combined; `intents` with no run returns `unavailable`, with a run that labelled nothing returns empty; `failedVerificationAfter` matches the "done, then failing `bun test`" turn and not one whose next prompt came first; `pathTouched` directory prefix but not a sibling; sub-agent turns carry `parentTurnKey`; an unknown `S:` throws; paging returns every match once |
| `list-changes.test.ts` | Oldest first; directory prefix; human edits after agent edits on one file; turn keys; paging |
| `search-capture.test.ts` | Each field matches; case-insensitive; snippet centred and clipped; a Bash command found, a Read tool's input not; a said-aloud quote found by a phrase; missing bodies skipped; `truncated` |
| `get-window.test.ts` (updated) | Turn range equals the matching time range; unknown and reversed keys throw; with observations: steps placed by time between L1 rows, an unreadable window and a gap each give one `not_watched` row with their reason, a sub-30 s sliver gives none, a view with no run gives one row for the range; without observations: unchanged from PR 4b; a cursor resumes at the first dropped row, including after a row is added before it |
| `render-capture-rows.test.ts` (updated) | `nextCursor` names the first dropped row; observation, not-watched, intent and check-output lines; a patch clipped to what's left and marked; a block full of quotes measured by its escaped length |
| `capture-evidence-key.test.ts` | Round trip for each kind; `O:<uuid>` parses and `O:3.2` doesn't; malformed keys are null |
| `resolve-capture-keys.test.ts` | Each kind found; `E:` tried in turn, span, then action order; a missing key is `Missing`; a window-item `O:` resolves |

Updated elsewhere:

- `tests/unit/copilot/build-assessment-tools.test.ts`:
  - the three new tools are registered;
  - on an attempt in progress, every tool behind `requireBehavioral` throws `CopilotToolUnavailableError` with the `not_submitted` sentence, `list_prompts` included, and the overview's `capture` block is `not_submitted`;
  - on a submitted attempt, the four changed tools return `unavailable` (or fall back) when `loadLatestCaptureView` says `no_capture_scope` or `record_not_ready`;
  - the record view loads once across two tool calls in one build;
  - `get_window`'s serialised result stays under `COPILOT_TOOL_RESULT_MAX_CHARS`.
- `tests/unit/copilot/build-copilot-messages.test.ts`: rule 8's keys, the find-then-read sentence and the in-progress rule.
- `tests/unit/workspace-mcp/build-workspace-mcp-server.test.ts`: the three new tools are listed.
- `tests/unit/recording-observations/build-observation-context.test.ts` (or the labeller's test that renders context): the context is unchanged with `observations: false`.
- `tests/unit/workspace-mcp/to-mcp-input-schema.test.ts`: `getWindowInputSchema`'s refine, its MCP nullable keys, and its strict JSON-schema conversion.
- New: `tests/unit/capture-query/fit-capture-query-page.test.ts`, and `tests/unit/copilot/to-copilot-capture-overview.test.ts` for the overview and session shapers.

`loadLatestCaptureView` and `resolveEvidence` are DB services, which the unit suite doesn't run against a database. The [dev-stack checks](#done-when) cover them.

## Done when

- `bun run check` passes after each checkpoint.
- On the dev stack (you run it), on the PR 4b attempt (Evalio, recorded, with `prompt_intent` and `recording_observation` runs), in the copilot:
  - "Did they run the tests after the agent said it was done?" is answered with `list_turns({ failedVerificationAfter: true })` then `get_window`. The answer cites `E:` keys that `resolve_evidence` resolves.
  - "What were they doing between <two times> when there were no prompts?" gets a `get_window` that returns observation steps with `O:` keys. `resolve_evidence` resolves them with a watch-at time.
  - `search_activity` finds a phrase the candidate said aloud, and a command they ran.
  - `list_turns({ intents: ["verify"] })` returns labelled turns.
  - "Who wrote <file>?" is answered with `list_changes`.
  - A window too big for one result comes back `truncated` with a cursor, and the next call continues with no row skipped or repeated.
- On an attempt with no recording, or one whose footage was purged before the record, the same window renders "not watched", never an empty stretch.
- On an attempt in progress, every session tool says the attempt is still in progress, `list_prompts` included. The overview gives its status, with a `not_submitted` capture block.
- Between submission and the record being ready, the new tools say `record_not_ready`, and `search_activity` and `resolve_evidence` answer as they do today.
- Once the record is ready but before its `prompt_intent` run completes, an intent filter returns `no_intent_labels`. Before its `recording_observation` run completes, `get_window` says `no_observation_run`.
- On an attempt from before PR 1, the new tools say `no_capture_scope`. On one submitted before PR 4, they say `record_not_ready`. In both, `search_activity` and `resolve_evidence` answer as they do today.
- An old copilot thread still renders its retired and unchanged tool calls by name.
- Over Claude Code's MCP connection, `list_turns`, `get_window` and `list_changes` are listed and answer.

## As built

Beyond the corrections above:

- **Shared pieces the plan didn't name.** `toParentTurnKey` (`to-parent-turn-key.ts`) gives a sub-agent session's launching turn to `listTurns`, `resolveCaptureKeys` and `list_agent_sessions`. `toCapturePreview` (`to-capture-preview.ts`) is the one whitespace-flatten-and-clip used by row lines and the tools' prompt previews. The copilot's result shapes come from `toCopilotCaptureOverview` and `toCopilotCaptureSessions` in `src/lib/helpers/copilot/`.
- **`get_window` loads only the bodies it can print.** It loads bodies for the first `CAPTURE_QUERY_WINDOW_MAX_ROWS` rows, since the renderer never keeps more, but renders every row so the omitted count stays right.
- **`search_activity` loads every turn's prompt, plan and reply** for a ready record, then fits the hits to the budget.

## Docs updated with this PR

- [pr-plan](pr-plan.md): the PR 5 row and section link this doc. The section's scope sentence says which tools change in place and which wait for PR 6.
- [07](07-query-api.md): types in `capture-query` files; `include.patches` as a render option and `include.observations` on `getWindow`; `outcome` values; `resolveEvidence` taking a view, with the record-first lookup in PR 6; `watchAt` instead of a link; the MCP allowlist.
- [08](08-migration.md#copilot-and-mcp): "picks the tools up unchanged" becomes the allowlist entries; the four in-place tools and their legacy fallbacks are named as PR 6's to remove.

## Out of scope

- **PR 6** ([pr6](pr6-cut-over.md)):
  - deleting `list_prompts`, `get_transcript_window`, `list_terminal_commands`, `transcriptSessions` and both legacy fallbacks;
  - trimming `resolveAssessmentEvidence` to the GitHub keys (`resolveGithubEvidence`) and turning `Legacy` into a `Github` arm;
  - deleting the old `E:`, `M:` and `O:<n>.<n>` keys instead of merging `parseEvalEvidenceKey` into the capture key parser: the two modules then own disjoint prefixes;
  - `workbenchMetrics` leaving the overview.
- **Eval-chain PR 3:** `resolveEvidence` against a run's pinned record with the "since corrected" flag ([06](06-insight-lineage.md)). **Eval-chain PR 4:** capture-key citation chips and Watch hrefs built from `watchAt`. Both moved out of PR 6, which has no judge citing capture keys.
- **Eval-chain 05, 06 and 11:** incidents' raw material via `getWindow` over a record, incident `O:X3:01` keys, and Approach.
- Caching the revived record view across copilot turns for large scopes ([07, open question 1](07-query-api.md#open-questions)): measure first.
- Copilot answers about an attempt in progress. A live view can come back behind the same functions if that's ever wanted ([Decisions](#decisions)).
- Follow-up scopes, cross-scope queries, and any write path ([07, Not in this cut](07-query-api.md#not-in-this-cut)).
- The workbench, which PR 6 removes.
