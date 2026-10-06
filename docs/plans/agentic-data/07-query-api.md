# 07 — Query API

Part of [README](README.md). Reads L1 ([03](03-canonical-model.md)), L2 ([04](04-session-record.md)) and L3 ([05](05-annotations.md)). Replaces today's copilot tools at the [cut over](08-migration.md#copilot-and-mcp). The record view, `getWindow` and `renderCaptureRows` ship early, in [PR 4b](pr-plan.md#pr-4b--recording-observations), because recording observations render each window's context with them.

No LLM consumer gets a whole session in context. They get a few read functions that **find** what matters (a filtered list of turns, a file's change history, a text search) and then **fetch** only that evidence (a window of rows, a batch of keys). Every function has a hard output budget, and pages instead of overflowing.

## One implementation, one source

The functions are **pure, over the L1 row types**, and don't know where the rows came from. They read a `CaptureView`:

| Field | Holds |
|---|---|
| `scopeId` | |
| `sources` | Per stream: source, capabilities, event and projected counts ([04](04-session-record.md#contents)) |
| `rows` | `CaptureRowSet`: `agentSessions`, `turns`, `spans`, `codeChanges`, `humanActions`, `commits`, `mediaCoverage` |
| `annotations` | The `capture_annotation` rows the view can see ([below](#annotations-in-a-view)) |
| `origin` | `record`, with `sessionRecordId` |

`CaptureRowSet` is the row part of `SessionRecord`. 04's record holds one beside `meta` and `recording`.

A view is always loaded from a session record, `{ kind: "record", sessionRecordId, annotationRuns }`, by `loadCaptureView`: `loadSessionRecord` ([04](04-session-record.md#reading-it)), plus the frozen metrics and the given model runs' rows. Readers differ only in which record they pass:

| Reader | Record | Runs |
|---|---|---|
| Evals, incidents, the recording check, Approach: anything that stores lineage ([06](06-insight-lineage.md)) | The one the run pins | The ones the run pins |
| The copilot and the workspace MCP | The attempt's newest `ready` record, via `loadLatestCaptureView` | The newest `completed` run of each model kind on it |

**There's no live source. The copilot answers only about submitted attempts** (decided 2026-10-05). Its session tools say so while an attempt is in progress. Between submission and the record being ready (about 15 minutes), they say the record isn't ready yet. Every reader then has a record, so there's one load path and nothing to keep in step with it. If mid-attempt answers are ever wanted, a live source can be added behind the same functions: the scope's L1 rows passed through the record's freeze and revive, without storing anything.

The load is a whole record (well under a megabyte). The copilot builds its tools per turn, so the builder memoizes one view per assessment for the turn: a ten-call turn loads each record once.

### Annotations in a view

The frozen rule metrics, keyed by `session_record_id`, and the rows of each model run in `annotationRuns` (`{ id, kind }`), which the view also carries, so a reader can tell a run that labelled nothing from no run. A consumer that stores lineage passes exactly the runs it pins, so what it queried is what it stored. The copilot passes the newest completed run of each kind, so a record whose labelling hasn't finished has none of that kind's labels yet.

Model kinds are `prompt_intent` and `recording_observation` ([11](11-recording-observations.md)). Observation rows carry a time range instead of (or as well as) a subject key, so the functions below match them by overlap.

A filter on a label the view doesn't have (intent, with no `prompt_intent` run) returns `{ kind: "unavailable", reason }`, never an empty list. An empty list would read as "no turn had that intent". This is [05](05-annotations.md#seen-nothing-vs-couldnt-see)'s rule applied to queries. The copilot's tools answer the same way when there's no view at all: the attempt predates capture, or its record isn't ready.

## The functions

All in `src/lib/helpers/capture-query/`, pure, one file each. Each returns typed rows plus `nextCursor` and `truncated`; [rendering](#rendering-and-budgets) is separate.

### `listTurns`

`listTurns({ view, filter, cursor, limit })`. Top-level and sub-agent turns, in time order. The filter, every field optional and combined with AND:

| Field | Matches turns |
|---|---|
| `agentSessionKey` | In one session (`S:`) |
| `from`, `to` | Overlapping the time range |
| `outcome` | `completed`, `interrupted`, `failed` |
| `intent` | Whose `prompt_intent` label is one of the given values (needs a model run) |
| `pathTouched` | With a span targeting the path or a `code_change` on it; a prefix matches a directory |
| `planMode` | Started in plan mode, or that exited plan mode with a plan |
| `verification` | `none`, `passed`, `failed`: the turn's spans with a `verification_category` |
| `failedVerificationAfter` | Followed, before the next prompt, by a failed check by anyone: an agent span or a candidate terminal command with a `verification_category`. The "agent said done, the tests said no" case |

Each item: the turn key, session key, start and end, outcome, the intent label if any, the prompt clipped to `CAPTURE_QUERY_PREVIEW_CHARS`, and counts of spans, changes (landed and rejected) and checks. No bodies. Bodies are what `getWindow` is for.

### `getWindow`

`getWindow({ view, range, include })`. Every L1 row in a range, in time order, with the annotations on those rows.

- `range` is `{ kind: "turns", fromTurnKey, toTurnKey }` or `{ kind: "time", from, to }`. A turn range is what the model usually has; a time range is what an incident or a recording gap has. PR 4b ships time ranges over L1 rows only; turn ranges, the observation lane and `include` come with PR 5.
- Rows: turns with their full prompt, final reply and plan (already capped at ingest and projection, with their `*_truncated` flags, [03](03-canonical-model.md#agent_turn)); spans with tool, targets, outcome and, for a check, its category and output tail; changes with path, origin, status, lines and retention; human actions; commits; media coverage that overlaps.
- **Recording observations that overlap the range** ([11](11-recording-observations.md#storage)), from PR 5: steps (app, activity, description), AI used outside the harness, and quotes, each keyed `O:<id>` and placed by time between the L1 rows. Window rows aren't rendered as lines; a stretch the range covers with no `observed` window renders one "not watched" line, so silence isn't read as idleness. A stretch with no prompts is answered from these alone.
- `include.patches` adds each change's patch. Off by default: patches are most of a window's size, and most questions are answered by path and line counts.
- The window spans sessions. A sub-agent's turns appear inside the parent turn that launched them, by time, carrying their own session key.

It's how evals attach "raw material" to an incident ([eval-chain 05](../eval-chain/05-incidents.md)): the incident's time range over the record.

### `listChanges`

`listChanges({ view, path, cursor, limit })`. A file's history, oldest first: every `code_change` on the path (a prefix matches a directory), each with its origin (`agent_tool`, `agent_shell`, `human`, `unattributed`) and attribution basis, status, lines added and removed, retention, the turn key and that turn's prompt preview.

This answers "who wrote this file, and after what instruction" per change. Per line ("who wrote line 40") needs line attribution, which stays with incidents ([04](04-session-record.md#out-of-scope)).

### `searchCapture`

`searchCapture({ view, query, limit })`. Case-insensitive substring search over turn prompts, final replies, plans, agent Bash commands, human terminal commands, commit messages, and recording observations' step descriptions, unhooked-AI descriptions and quotes said aloud. Each hit is a key, the field it matched and a snippet around the match. It replaces `search_activity`, which searched workbench prompts and terminal events.

Substring, not embeddings: within one scope the text is small, and exact matches are what a recruiter means. If semantic search comes, it's a copilot index across many scopes, never an eval input: an eval must reach the same evidence on a re-run, and a similarity ranking over a changing index doesn't.

### `resolveEvidence`

`resolveEvidence({ keys, sessionRecordId, scopeId })` in `src/server/services/capture-query/resolve-evidence.ts`. A service, not pure: it loads what it needs per key.

- Capture keys (`S:`, `E:`, `D:`, `R:`) are looked up in the record first when `sessionRecordId` is set, then in live L1. Each resolution says where it was found (`record`, `live`, `missing`) and, when found in the record, whether live L1 now differs ([06](06-insight-lineage.md#citations-resolve-against-the-record)).
- `O:<id>` keys resolve from `capture_annotation` to their range, label and a Watch link into the Recording sheet, hidden once footage is purged ([11](11-recording-observations.md#evidence-keys)). Incident moments (`O:X3:01`) resolve from the incident, as [eval-chain 06](../eval-chain/06-targeted-recording-check.md) says.
- `C:`, `P:` and `T:` resolve as today, from the GitHub mirrors and assessment milestones.
- At most `CAPTURE_QUERY_MAX_KEYS` keys per call (today's `COPILOT_RESOLVE_EVIDENCE_MAX_KEYS`, renamed and moved).

It replaces `resolve-assessment-evidence.ts`. The eval report, the detail page snippets and the copilot `resolve_evidence` tool all call it. The copilot passes the newest ready record it reads from. The judges' `resolveEvalEvidenceKeys` passes the pinned record, and treats `missing` as a rejected citation.

## Rendering and budgets

The functions return typed rows. LLM callers render them with `renderCaptureRows({ rows, bodies, budgetChars, toTimeLabel, include, intents })` in `src/lib/helpers/capture-query/`: one compact line per row, keyed, indented under its turn, the way the transcript window renders today. L1 rows carry body hashes, not text, so the caller loads the bodies its rows name with `loadCaptureBodies` and passes them in. `toTimeLabel` lets the recording labeller print clip-relative times where the copilot prints the wall clock. `include: { patches, checkOutput }` is all off for the labeller, so its context doesn't change; `intents` adds `prompt_intent` labels to turn lines.

Budgets:

| Constant (`src/lib/constants/capture.ts`) | Default | Bounds |
|---|---|---|
| `CAPTURE_QUERY_PREVIEW_CHARS` | 300 | A prompt or reply in a list item |
| `CAPTURE_QUERY_LIST_LIMIT_DEFAULT`, `_MAX` | 20, 50 | Items per page in lists |
| `CAPTURE_QUERY_WINDOW_MAX_ROWS` | 60 | Rows per window (today's `COPILOT_TRANSCRIPT_WINDOW_MAX_ROWS`) |
| `CAPTURE_QUERY_MAX_KEYS` | 20 | Keys per resolve |

Plus the caller's character budget: the copilot passes `COPILOT_TOOL_RESULT_MAX_CHARS` (12,000); an eval passes its own per-incident budget.

**Rows are dropped whole, never cut.** When the next row would exceed the budget, rendering stops, sets `truncated`, and returns the cursor of the first dropped row so the caller can page. Text inside a row is already capped where it entered L1, so a row's size is bounded. The one exception is a patch, clipped to what's left of the budget and marked: a reader then knows the diff is partial, and `getWindow` without patches always fits.

## Copilot tools

Today's assessment tools are replaced at the cut over. All read the newest ready session record of a submitted attempt. They keep today's per-call scope check (`requireBehavioral`), which also refuses an attempt that isn't submitted yet, with a sentence the model can pass on.

| Tool | Function | Replaces |
|---|---|---|
| `get_assessment_overview` | Metrics, L1 counts, stream coverage and capabilities | Itself, minus workbench metrics |
| `list_agent_sessions` | `view.rows.agentSessions`, with turn counts and the parent of each sub-agent | Itself |
| `list_turns` | `listTurns` with the filter above | `list_prompts` |
| `get_window` | `getWindow`; patches opt-in | `get_transcript_window` |
| `list_changes` | `listChanges` | (new) |
| `search_activity` | `searchCapture` | Itself; same name, so stored threads stay labelled |
| `resolve_evidence` | `resolveEvidence` over the newest ready record | Itself |

`list_terminal_commands` goes: a candidate's commands are found with `search_activity` and read in `get_window`, and checks are a `list_turns` filter.

`CopilotToolName` is TS-only, and stored threads label old tool calls by name, so the retired values stay with a comment, as `get_reasoning_graph` does. Old threads keep their old keys in their stored results; after the [purge](08-migration.md#deleting-the-old-data) those keys resolve `missing` and render as plain text.

Tool descriptions teach the pattern in one line each: find with `list_turns`, `list_changes` or `search_activity`, then read with `get_window` or `resolve_evidence`. The system prompt says the same once, as rule 18.

The workspace MCP server picks the tools up through `build-copilot-tools.ts`, unchanged.

## Not in this cut

- **Cross-scope queries** ("which candidates on this brief never ran tests"). That's analytics over metrics ([09](09-analytics-export.md)), not this API. The copilot's `compare` reads metrics.
- **A write path.** Nothing here writes L1 or L3.
- **Follow-up scopes.** The functions work on any view, but no copilot tool exposes a follow-up scope until the follow-up answer board reads L1.

## Files

| File | Change |
|---|---|
| `src/lib/types/capture.ts` | `CaptureRowSet`, `CaptureView`, `CaptureViewSource`, filter and result types |
| `src/lib/types/session-record.ts` | `SessionRecord` holds a `CaptureRowSet` |
| `src/lib/constants/capture.ts` | The query budgets |
| `src/lib/schemas.ts` | `listTurnsInputSchema`, `getWindowInputSchema`, `listChangesInputSchema`; the old window and page schemas go |
| `src/lib/helpers/capture-query/list-turns.ts`, `get-window.ts`, `list-changes.ts`, `search-capture.ts`, `render-capture-rows.ts` | **new**, pure |
| `src/server/services/capture-query/load-capture-view.ts` | **new** (PR 4b): the record source |
| `src/server/services/capture-query/load-latest-capture-view.ts` | **new**: the copilot's pick, the newest ready record and the newest completed runs on it |
| `src/server/services/capture-query/resolve-evidence.ts` | **new**, replacing `assessment-activity/resolve-assessment-evidence.ts` |
| `src/server/services/copilot/build-assessment-tools.ts` | The tools above; the view memoized per turn |
| `src/lib/enums/copilot.ts` | `ListTurns`, `GetWindow`, `ListChanges`; retired values kept |
| `src/lib/constants/copilot.ts` | `COPILOT_TRANSCRIPT_WINDOW_MAX_ROWS`, `COPILOT_RESOLVE_EVIDENCE_MAX_KEYS` move to capture |
| `tests/unit/capture-query/*` | One fixture `CaptureRowSet` with a sub-agent, a plan-mode turn, a failed verify after a "done" reply, and human edits to an agent-written file |

## Done when

- On an attempt in progress, the copilot's session tools say the attempt is still in progress, never an empty answer.
- `listTurns({ intent })` with no `prompt_intent` run returns `unavailable`, not an empty list.
- A window over the budget returns whole rows, `truncated`, and a cursor that pages to the rest with no row skipped or repeated.
- The copilot answers "did they run the tests after the agent said it was done?" with `list_turns({ failedVerificationAfter })` then `get_window`, citing `E:` keys that `resolve_evidence` resolves.
- An old copilot thread still renders its retired tool calls by name.
- On an attempt with recording observations, `get_window` over a stretch with no prompts returns its observation steps with `O:` keys that `resolve_evidence` resolves, and `search_activity` finds a phrase the candidate said aloud.
- On an attempt without them (a take-home, or footage purged before the record), the same window renders "not watched", never an empty stretch.

## Open questions

1. **View cost on large scopes.** A whole-record load per copilot turn, plus every turn's bodies for a search, is simple and fine at today's sizes. If a scope grows past a few thousand rows, the revived view can be cached by record id: a ready record never changes. Recommendation: measure first; don't build it now.
