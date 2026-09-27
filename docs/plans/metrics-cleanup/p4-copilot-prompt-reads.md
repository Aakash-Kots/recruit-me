# P4 — Copilot prompt reads

**PR title:** `perf(copilot): read prompts from events instead of the full disclosure`

Part of [README](README.md) · Track: Performance · Parallel-safe with: P1, P2, P3, B1, B2, B3, B4, B5.

## Context

The copilot's `list_prompts` and `search_activity` tools need one thing: the candidate's prompts. To get them, they call `loadWorkbenchDisclosure`, the loader behind the whole dashboard panel. It runs 10 queries in parallel:
- the metrics row;
- an activity probe;
- the prompt join;
- the sessions;
- the reasoning snapshot (2 queries);
- the repository capture config;
- the first config change;
- a re-select of `disclosureVersion`;
- a keyed worktree.

Then it throws away everything except `prompts`.

This costs more than it looks:
- **Pool pressure.** The web pool is `DB_POOL_MAX` 10 (`src/server/db/client.ts:34`). One `search_activity` call fires the 10 disclosure queries, a second reasoning snapshot read (2), and the terminal-command page at the same moment. That queues behind its own pool, and the model's tool loop may call it several times per answer.
- **Double reads.** `search_activity` reads the reasoning snapshot twice: once inside the disclosure and once directly.

P4 gives the prompts one lean, event-based loader that both readers share: the copilot and the dashboard timeline. The 09b removal then drops a single join from it instead of rewriting two readers.

What it does **not** change:
- the tool contracts: names, inputs, `E:<sessionEventId>` keys, paging, `CopilotPromptPage`;
- the score fields. `assessment_prompt` stays LEFT JOINed for `scoreStatus`, `qualityScore`, `qualityDimensions` and `qualityRationale` until the 09b removal;
- `get_assessment_overview`, which needs the full dashboard and keeps `loadBusinessAssessmentDashboard`;
- the candidate audience gate, which still runs through `resolveWorkbenchDisclosure`.

## Depends on

- **P2** (reasoning graph removal) drops the 2 reasoning snapshot queries from the disclosure loader and from `SearchActivity`. If P2 lands first, this PR's `SearchActivity` edit rebases onto that, and the counts become: disclosure 8, `list_prompts` 9 → 3 and `search_activity` 9 → 3.

- **main `60b8edf`** (A1, #120, moved the copilot helpers; line numbers here are against it). Nothing else in the series.
- **P3** doesn't block P4. P3 gates *when* `assessment_prompt` rows are written, and it keeps them complete, so the score annex reads the same.

## Current code (read before coding)

- **Copilot prompt source.** `src/server/services/copilot/build-assessment-tools.ts`:
  - 79–95 `loadDisclosedPrompts(scope, database)` calls `loadWorkbenchDisclosure` with `DashboardAudience.Business` and `scope.status`. It returns `disclosure.prompts`, or `[]` off the Available arm;
  - 111–117 `requireBehavioral` loads the scope (1 query) and refuses V1 through `requireBehavioralScope` (`src/server/services/copilot/helpers.ts:373`);
  - 200–232 `ListPrompts` offset-pages the full list in memory, keyed by `toReasoningEvidenceKey({ kind: SessionEvent, eventId: prompt.sessionEventId })`;
  - 346–382 `SearchActivity` runs `Promise.all` over `loadDisclosedPrompts` (354), `loadLatestReasoningSnapshot` and `listBusinessWorkbenchTerminalCommands`, then calls `searchAssessmentActivity`.
- **Search.** `src/server/services/copilot/helpers.ts:610-668` uses only `prompt.text` and `prompt.sessionEventId` (621–630). Its input type (131–142) takes `readonly WorkbenchPromptView[]`.
- **Disclosure loader.** `src/server/services/workbench/load-workbench-disclosure.ts:53-216`:
  - `Promise.all` at 69–157;
  - the prompt join at 82–97: `assessment_prompt` INNER JOIN `assessment_session_event`, ordered by `occurredAt` then `assessment_prompt.id`;
  - 140–144 re-select `assessment.disclosureVersion`, used only at 186–190;
  - 200–207 map rows through `toWorkbenchPromptView`.
- **The gate.** `resolveWorkbenchDisclosure` (`src/lib/helpers/workbench/resolve-workbench-disclosure.ts:82-118`):
  - NoActivity when `metrics === null && !hasActivity` (94–96);
  - PendingSubmission only for the Candidate audience before release (98–103);
  - otherwise Available with the prompts as passed.
- **Why the Business audience needs no gate.** Every prompt row joins a stored event, and any stored event makes `hasActivity` true (196–199). The Business audience never hits PendingSubmission. So for Business, "Available with prompts" equals "the prompt list". "NoActivity" and "Available with no prompts" both yield `[]`. The lean loader is exactly equivalent without calling the resolver.
- **Only other caller.** `toAssessmentDashboard` (`src/server/services/assessment-activity/load-assessment-dashboard.ts:81-106`) already holds `disclosureVersion` (resolved at 90) and skips the loader for V1.
- **View type.** `WorkbenchPromptView` (`src/lib/types/workbench.ts:1522-1537`). Where each field comes from:

  | Field | Source today | Source after P4 |
  |---|---|---|
  | `sessionEventId`, `agentSessionId`, `occurredAt` | prompt row / event | event |
  | `text`, `textTruncated` | event payload | event payload |
  | `charCount`, `wordCount` | prompt row (a copy of the payload) | event payload |
  | `msSincePreviousPrompt`, `msSincePreviousTurnEnd` | prompt row, frozen at insert | `computePromptGaps` at read |
  | `scoreStatus`, `qualityScore`, `qualityDimensions`, `qualityRationale` | prompt row | LEFT JOINed prompt row (09b, removed later) |
  | `id` | prompt row id | **removed** (see Decisions) |

  `prompt.id` is read in one place: the React key at `src/shared-components/workbench-prompt-timeline.tsx:198`.
- **Gaps.** `computePromptGaps` (`src/lib/helpers/workbench/compute-prompt-gaps.ts`) is pure. `recordWorkbenchPrompts` feeds it through a private `groupTimingBySession` (`src/server/services/workbench/record-workbench-prompts.ts:49-69`, types 23–33, `TIMING_EVENT_KINDS` 39–42).
- **Indexes.** `(assessmentId, kind, occurredAt)` on session events (`src/server/db/schema.ts:1586`) and unique `session_event_id` on prompts (`1873`) cover both new queries.

## Change

### 1. One event-based prompt loader

- **New service** `src/server/services/workbench/list-workbench-prompt-views.ts`:

  ```ts
  type ListWorkbenchPromptViewsInput = {
    assessmentId: string;
    database?: DbOrTransaction;
  };

  // Business-safe only: no audience gate, so a candidate view must go through loadWorkbenchDisclosure.
  /** An assessment's prompts, oldest first, read from their events with any advisory score attached. */
  export async function listWorkbenchPromptViews(
    input: ListWorkbenchPromptViewsInput,
  ): Promise<WorkbenchPromptView[]>;
  ```
- **Two queries in `Promise.all`:**
  1. `prompt_submitted` events with a non-null `agentSessionId`, LEFT JOIN `assessment_prompt` on `sessionEventId`, ordered by `occurredAt`, then event `id`. It selects the event id, session, payload and time, plus the four score columns.
  2. `agent_turn_completed` events: `agentSessionId` and `occurredAt` only.
- **Gaps come from the events.** The service folds both lists into `groupPromptTimingBySession`, then calls `computePromptGaps` per prompt. This is the same arithmetic `recordWorkbenchPrompts` stores, run over every event now present instead of the ones present at insert.
- **The prompt set is unchanged in practice.** `recordWorkbenchPrompts` writes a row for every `prompt_submitted` with a session, in the same transaction. The LEFT JOIN differs from today's INNER JOIN only for pre-09a prompts that never got a row. Those now appear as "Not yet scored" instead of being hidden.

### 2. Shared timing helper

- **Move `groupTimingBySession`** from `record-workbench-prompts.ts` to `src/lib/helpers/workbench/group-prompt-timing-by-session.ts`, exported as `groupPromptTimingBySession`.
- **Move `PromptTimingEvent` and `PromptTimingBySession`** to `src/lib/types/workbench.ts`.
- **Both services import it.** `recordWorkbenchPrompts` keeps its `TIMING_EVENT_KINDS` and its behavior.

### 3. The view mapper takes an event

- **`ToWorkbenchPromptViewInput`** (`src/lib/types/workbench.ts:1514-1518`) becomes:

  ```ts
  /** A prompt event, its read-time gaps, and its 09b score row when one exists. */
  export type ToWorkbenchPromptViewInput = {
    sessionEventId: string;
    agentSessionId: string;
    payload: PromptSubmittedPayload;
    occurredAt: Date;
    gaps: PromptGaps;
    score: StoredPromptScore | null;
  };
  ```
- **`StoredWorkbenchPrompt`** (1499–1511) shrinks to `StoredPromptScore`: `scoreStatus`, `qualityScore`, `qualityDimensions`, `qualityRationale`.
- **`toWorkbenchPromptView`** (`src/lib/helpers/workbench/to-workbench-prompt-view.ts:23-48`) reads the counts from `payload`. A `null` score reads as `Pending` with null score fields, the same rule it already applies to an unknown status.
- **`WorkbenchPromptView` drops `id`.** The timeline keys on `sessionEventId`.

### 4. Readers switch to the loader

- **Copilot.** Delete `loadDisclosedPrompts` (79–95). `ListPrompts` (207) and `SearchActivity` (354) call `listWorkbenchPromptViews({ assessmentId: scope.assessmentId, database })` directly. `requireBehavioral` still refuses V1 first. Drop the now-unused `loadWorkbenchDisclosure`, `DashboardAudience` and `WorkbenchDisclosureKind` imports.
- **Disclosure loader.** Replace the 82–97 query and the 200–207 map with `listWorkbenchPromptViews({ assessmentId, database })` inside the same `Promise.all`. The candidate gate is untouched, because the resolver still decides whether `prompts` is shown.

### 5. Drop the `disclosureVersion` re-select

- **`LoadWorkbenchDisclosureInput` gains `disclosureVersion: AssessmentDisclosureVersion`.**
- **`toAssessmentDashboard` passes `version`** (`load-assessment-dashboard.ts:90`).
- **Delete the query at 140–144** and use the input at 186–190.

### Queries per call

| Call | Before | After |
|---|---|---|
| `list_prompts` | 1 scope + 10 disclosure = 11 | 1 scope + 2 = 3 |
| `search_activity` (excluding terminal commands and the commit `ILIKE`, both unchanged) | 1 + 10 + 2 snapshot = 13 | 1 + 2 + 2 = 5 |
| dashboard `loadWorkbenchDisclosure` | 10 | 10 (−1 re-select, +1 turn ends) |

## Schema changes

None. The 09b removal later drops `assessment_prompt`, and with it the LEFT JOIN and the four score fields.

## Files added / changed

| File | Change |
|---|---|
| `src/server/services/workbench/list-workbench-prompt-views.ts` | **new** |
| `src/lib/helpers/workbench/group-prompt-timing-by-session.ts` | **new**, pure, moved from `record-workbench-prompts.ts` |
| `src/lib/types/workbench.ts` | `ToWorkbenchPromptViewInput`, `StoredPromptScore` (replaces `StoredWorkbenchPrompt`), `PromptTimingEvent`, `PromptTimingBySession`; `WorkbenchPromptView` drops `id` |
| `src/lib/helpers/workbench/to-workbench-prompt-view.ts` | event input, computed gaps, nullable score |
| `src/server/services/workbench/record-workbench-prompts.ts` | import the moved helper |
| `src/server/services/workbench/load-workbench-disclosure.ts` | use the loader; `disclosureVersion` input; drop two inline queries |
| `src/server/services/assessment-activity/load-assessment-dashboard.ts` | pass `disclosureVersion` |
| `src/server/services/copilot/build-assessment-tools.ts` | delete `loadDisclosedPrompts`; call the loader |
| `src/shared-components/workbench-prompt-timeline.tsx` | key on `sessionEventId` |

## Verification

1. **`bun run check`** passes.
2. **Vitest:**
   - `tests/unit/workbench/to-workbench-prompt-view.test.ts`, with fixtures rebuilt on the event input:
     - the four existing cases (pending, scored, failed, unknown status);
     - new: a `null` score reads as `Pending` with no score fields;
     - new: counts come from the payload and the gaps pass through.
   - `tests/unit/workbench/group-prompt-timing-by-session.test.ts` (**new**):
     - groups by session;
     - drops a null session;
     - keeps prompts and turn ends apart;
     - doesn't mutate its input.
   - `tests/unit/workbench/compute-prompt-gaps.test.ts` passes unchanged.
   - `tests/unit/copilot/build-assessment-tools.test.ts`, still registering ten tools, plus:
     - `list_prompts` on a V5 assessment reads only `assessment` and `assessment_session_event`, never `assessment_workbench_metrics`, `assessment_reasoning_snapshot` or `assessment_repository`;
     - it returns `E:` keys oldest first, with gaps computed across two sessions;
     - a two-page cursor walk returns the right `nextCursor` and `totalCount`;
     - the existing V1 case still throws `CopilotToolUnavailableError` after only the scope query.
   - `tests/unit/workbench/pick-prompt-extremes.test.ts` and `compute-prompt-dimension-means.test.ts`: the fixtures drop `id`.
3. **Manual, with the user's running stack.** Ask the user to start it:
   1. On an org assessment detail page with scored prompts, the timeline shows the same prompts in the same order, with the same score chips, rationale and gaps as before.
   2. Ask the copilot to "list the prompts" for that assessment. The page, keys and scores match the timeline.
   3. Ask it to search that assessment for a word from one prompt. The prompt hit resolves through `resolve_evidence`.
   4. On a V1 assessment, the copilot still says behavioral data is unavailable.
   5. As the candidate, before release the panel reads pending, and after release it shows the same prompts.

## Decisions

- **Both readers use the loader, not just the copilot.** Leaving the dashboard on the old join would keep two prompt sources until the 09b removal and make that PR touch both. **Recommendation: switch both in P4.**
- **LEFT JOIN, not INNER, for the score annex.** It makes the event the prompt's identity now, so the 09b removal only deletes the join. The one visible difference is that pre-09a prompts without a row appear as "Not yet scored". **Recommendation: LEFT JOIN.** The fallback is INNER JOIN, with the 09b removal flipping it, if the user wants zero visible change.
- **Compute gaps at read time, not from the stored columns.** It is one small indexed query, it is what the 09b removal needs anyway, and it corrects prompts whose earlier events arrived late. For in-order capture the values are identical. **Recommendation: compute.**
- **Drop `WorkbenchPromptView.id`.** Its one reader is a React key, and `sessionEventId` is unique and stable. **Recommendation: drop.** The fallback is to keep it as `score?.id ?? sessionEventId`, but that is a field with two meanings.
- **No shared gate helper.** For the Business audience the gate is provably a no-op on prompts (see Current code). The copilot's V1 refusal stays in `requireBehavioralScope`. **Recommendation: document the equivalence in the loader's comment rather than extract `resolveWorkbenchDisclosureGate`.**
- **Include the `disclosureVersion` re-select fix.** It is in the file P4 already edits, and it removes a query from every dashboard and `get_assessment_overview` call. **Recommendation: include.**
