# 11 — Approach

Part of [README](README.md). Depends on [10](10-session-record.md). Independent of the eval chain: it neither waits for Code nor feeds AI collaboration.

**Approach** shows a recruiter how the candidate went at the problem:

- what they did first;
- whether they planned, and what the plan was;
- how they split the work;
- the decisions and changes of direction along the way;
- how they checked their work;
- where the time went.

It's **informative, not an eval.** It has no level, no tile in the eval grid, and nothing reads it to grade.

## Why

The evals answer "is the code good?" (Code), "did they oversee the agent?" (AI collaboration) and "how did they use git?" (Engineering process). None of them answers the question a recruiter usually asks first: **how did this person go at the problem?**

The session record ([10](10-session-record.md)) has everything needed to answer it. [07](07-ai-collaboration-judge.md) drops prompt clarity and task breakdown from grading, because grading style is gameable. Approach is where a recruiter still sees how someone breaks a problem down and how they ask for things, **described, not scored**.

## Principles

- **Describes, never judges.** No "good", "strong", "careful" or "sloppy". It says what happened, and the recruiter decides what it means. A verifier enforces this (below).
- **The structure is computed; only the words are generated.** Splitting into work units, phase kinds, time allocation, the first-minutes facts and decision candidates are all deterministic. The LLM writes titles, summaries, the headline and decision text over that skeleton, and can't change it.
- **Every claim cites.** Each sentence carries evidence keys (`E:`, `M:`, `C:`, `D:`, `T:`, `O:`) that resolve in the session record. An uncited sentence is dropped.
- **It states its limits.** What wasn't captured is said on the page, not left for the recruiter to guess.

## What the recruiter sees

### Answer card

A new card on the overview board, **Approach**, beside Working with AI:

- **Headline:** one sentence. For example: "Read the repo for 6 min, had the agent plan the API in plan mode, then built it endpoint by endpoint, running the tests after each."
- **Phase strip:** a horizontal bar of the phases, each sized by active time and coloured by kind.
- **One fact line:** "First edit at 7 min · 4 test runs · 3 commits".
- **Pending variant:** "Ready about 15 min after submission". That's the telemetry grace ([10](10-session-record.md)).

### Sheet (`?section=approach`)

1. **Headline.**
2. **Phases.** A vertical timeline, one row per work unit:
   - the phase kind label, time range and active minutes;
   - a generated title and a ≤ 60-word summary;
   - citation chips;
   - the files it touched (top 3 by lines);
   - test runs passed and failed;
   - **Watch** (the existing `recording-moment-jump-button.tsx`), seeking to the phase start when it's recorded.
3. **The first minutes:**
   - time to the first prompt and to the first landed edit;
   - files read before the first edit (agent `Read`s and the candidate's opened files);
   - whether anything was run before the first edit;
   - whether plan mode was used;
   - on timed attempts, what the recording shows (below).
4. **The plan:**
   - the verbatim plan text if a turn exited plan mode (collapsed, expandable);
   - the task list with done and open marks.
   - Otherwise: "No written plan was captured." It's a fact, not a criticism. Many people plan in their head.
5. **Key decisions:** up to 5, in time order. Each one gives:
   - what happened;
   - the reason **if they stated it** (a quoted prompt span), else "No reason stated";
   - citations.
6. **How they asked:**
   - prompt counts by intent and scope (`prompt_intent`, [10](10-session-record.md));
   - median prompt length;
   - their first prompt verbatim;
   - a collapsed list of every prompt, grouped by phase, with intent tags;
   - ≤ 2 descriptive sentences.
7. **Limits:** one line per gap, from `sources` and `recording`. For example:
   - "Take-home, so not recorded";
   - "Hand edits before V7 aren't attributed";
   - "Only Claude Code is captured";
   - "3 prompts while not recording".
8. **Footer:** "Describes how they worked. Not scored."

**Links into AI collaboration.** An incident ([05](05-incidents.md)) whose edits or prompt fall inside a phase shows as a small "Incident X3 →" on that phase. The link is a deterministic join on shared `D:` and `E:` keys. It appears once AI collaboration has completed and is absent before.

**Every page touched** keeps its `loading.tsx` page-shaped. The sheet gets a skeleton of phase rows.

## Pipeline

A new function, `assessment-approach`, in `workers/workflows/approach/build-approach.ts`.

**Triggers:**

- `assessment/evals.requested`, sent at collection;
- `assessment/approach.requested`, for regenerate.

Singleton keyed by `assessmentId`, mode `queue`.

**Steps** (only keys and counts cross steps):

1. **`claim`:** create or reset the `assessment_approach` row for this head, guarded on attempt. Exit if stale.
2. **`session-record`:** `step.invoke` the build ([10](10-session-record.md)).
3. **`eligibility`:** settle `not_assessable` if the record has no turns and no candidate edits. This covers no capture at all, and a non-instrumented environment where only commits exist (Engineering process covers those). The reason is `NoCapturedActivity`, a TS-only `AssessmentEvalSettleReason` member.
4. **`prompt-intent`:** `step.invoke` the `prompt_intent` annotation ([10](10-session-record.md)). Skipped if there are no prompts. On failure, carry on without intents; phases fall back to the rules that don't need them, and "How they asked" shows counts only.
5. **`build-skeleton`:** deterministic. Splits the session into work units, assigns phase kinds, computes time allocation, the first-minutes facts and decision candidates. Writes `result.skeleton`.
6. **`observe-opening`:** timed attempts with footage only (below). Writes `result.opening`.
7. **`narrate`:** one call on `runEvidenceKeyJudge`. Verifies, then writes `result.narrative` and sets `completed`.

**Failure:** `onFailure` sets `failed`. If `narrate` fails after retries, the run **still completes from the skeleton**, flagged `narrativeFailed`. The sheet shows the phases with their kind labels and facts, without titles or summaries. That's still useful, and it's honest.

**Timing:** the record is ready ~15 min after submit (the grace), and Approach adds ~1–2 min: one or two annotation batches, at most one Gemini call, and one narrative call. It lands at about the same time as AI collaboration, or before it.

## Work units

`segmentWorkUnits({ record, intents })` in `src/lib/helpers/approach/segment-work-units.ts`. It's pure and unit-tested on the [10](10-session-record.md) fixtures.

1. **Orientation.** First activity → the first landed edit (any origin). It's always unit `U1` if it lasts ≥ `APPROACH_MIN_UNIT_MS` (default 2 min). Otherwise it merges into the next unit.
2. **Cut points** after that:
   - a counted commit;
   - an idle gap ≥ `SESSION_RECORD_IDLE_GAP_MS`;
   - a turn in plan mode, or one that exits plan mode;
   - a prompt with intent `plan` or `redirect`, or scope `whole_task`.
3. **Merge** any unit shorter than `APPROACH_MIN_UNIT_MS` into its shorter neighbour.
4. **Cap** at `APPROACH_MAX_UNITS` (default 8), by repeatedly merging the adjacent pair with the least combined active time.

**Each unit carries facts.** The skeleton stores these, and the UI renders them directly:

- span and active time;
- prompt keys and their intents;
- files touched, with lines added by agent and by candidate;
- verify runs (passed and failed);
- rejected and modified edits;
- reverted or rewritten agent lines;
- tasks created and completed;
- the commit that closes it;
- recording coverage.

### Phase kinds

`ApproachPhaseKind` is TS-only (stored in jsonb). It's assigned by a **fixed rule** in `assign-phase-kind.ts`, first match wins:

| Kind | Rule |
|---|---|
| `orient` | the orientation unit |
| `plan` | contains a plan-mode turn or a plan exit, or most of its prompts are `plan` |
| `debug` | contains a failing verify command or agent failure, and most of its prompts are `fix` |
| `verify` | most prompts are `verify`, or more verify runs than prompts and < `APPROACH_BUILD_MIN_LINES` (default 20) lines added |
| `refine` | most prompts are `refactor` or scope `small_tweak` |
| `wrap_up` | the last unit, ends at or after the last commit, and < `APPROACH_BUILD_MIN_LINES` lines added |
| `build` | otherwise |

When intents are missing (step 4 failed, or a unit has no prompts), the intent clauses are skipped, and a unit of hand edits only is `build` or `refine` by lines.

**Why a rule and not the LLM.** The same session must get the same strip every time. A recruiter comparing two candidates is comparing their strips, and that comparison is only fair if the strips are drawn the same way.

## Decision candidates

`listDecisionCandidates({ record, units, intents })`, pure. Each candidate gets a key (`K1`…) and its evidence keys:

| Candidate | Found when |
|---|---|
| Set a plan | a plan exit, or ≥ 2 tasks created in one turn |
| Changed direction | a `redirect` prompt |
| Turned down the agent | a rejected or modified agent edit |
| Undid agent work | ≥ `EVAL_CHAIN_CAUGHT_MIN_LINES` agent lines removed in a later turn or by hand ([05](05-incidents.md)'s rule) |
| Dropped an approach | ≥ `APPROACH_ABANDONED_MIN_LINES` (default 30) lines landed on a path, then removed before HEAD |
| Took over by hand | a stretch of ≥ `APPROACH_HAND_STRETCH_MIN_LINES` (default 20) candidate lines on a file the agent had been editing |
| Started testing | the first verify command, if it isn't in `U1` |
| Left work open | tasks created and never completed by submit |

The list is capped at `APPROACH_MAX_DECISION_CANDIDATES` (default 12), by evidence size. The LLM **chooses** up to 5 and writes their text. It can't invent a decision that isn't a candidate.

## The opening on the recording

Timed attempts with footage only. Take-homes and ineligible recordings skip this, and the first-minutes block is telemetry only.

- **Window:** the first take's start → the first landed edit, capped at `EVAL_CHAIN_RECORDING_WINDOW_MAX_MS` (5 min). A cap that hits is noted ("first 5 min watched").
- Below 50% segment coverage, it's skipped, as in [06](06-targeted-recording-check.md).
- **It reuses** PR 1's kept clip and observer primitives ([06](06-targeted-recording-check.md)), with a categorical schema, `openingObservationSchema`, in `schemas.ts`:

| Field | Values |
|---|---|
| `onScreen` | `ObservedApp`s seen, in order |
| `readBrief` | yes / no / unclear + moment |
| `exploredRepo` | opened files or browsed the tree: yes / no / unclear + moment |
| `ranApp` | ran the app or tests: yes / no / unclear + moment |
| `consultedDocs` | docs or search in a browser: yes / no / unclear + moment |
| `spoken` | ≤ 2 verbatim quotes, each with a moment |

- **Moment keys:** `O:OP:01`. The `O:` parser becomes `O:<clip>:<n>`, where the clip is an incident key ([06](06-targeted-recording-check.md)) or `OP`. Whichever of PR 4 and PR 7 lands first makes that parser change.
- **Prompt version:** `APPROACH_OPENING_PROMPT_VERSION = 1`.
- A failed call leaves `opening` null. The block falls back to telemetry, and the run goes on.

## The narrative

One call on `runEvidenceKeyJudge`.

- **Input:**
  - the brief;
  - the skeleton: units with kinds and facts, decision candidates, time allocation, first-minutes facts;
  - each unit's prompts and final assistant text, truncated;
  - the opening observation;
  - `sources`.

  It gets no eval output, so Approach can't drift toward a grade.
- **Output** (`approachNarrativeSchema` in `schemas.ts`):
  - `headline`: one sentence, ≤ 35 words, cited.
  - `phases`: exactly one entry per unit key. `{ unitKey, title (≤ 8 words), summary (≤ 60 words), citations }`. **No kind field**; kinds come from the rule.
  - `decisions`: ≤ 5. `{ candidateKey, title, whatHappened, statedReason: { quote, key } | null, citations }`.
  - `howTheyAsked`: ≤ 2 sentences, cited.
- **Verifier** (`verify-approach-narrative.ts`):
  - every citation resolves in the record, or is an `O:OP` moment;
  - every unit key appears exactly once, and every candidate key is real;
  - every `statedReason.quote` is present in the cited prompt; otherwise the reason becomes null;
  - a sentence containing a term from `APPROACH_EVALUATIVE_TERMS` ("good", "poor", "strong", "weak", "careful", "sloppy", "impressive", …) is dropped. A dropped headline gets one retry, then falls back to a fixed template built from the strip ("Spent 8 min orienting, 1 planning, 31 building and 6 verifying").
- **Prompt version:** `APPROACH_PROMPT_VERSION = 1`, stored on the row with the model and provider that served it.

## Storage

A new table, `assessment_approach`. It isn't an `assessment_eval_run`: adding it to the `assessment_eval` enum would put it in brief eval pickers, eval distributions, copilot eval lists and the tile grid, and it is none of those.

| Column | Type | Notes |
|---|---|---|
| `id` | text pk | |
| `assessment_id` | fk → `assessment`, cascade | |
| `head_sha` | text | |
| `session_record_id` | fk → `assessment_session_record`, set null | the input it was built from |
| `status` | the existing `assessment_eval_run_status` pgEnum | `pending`, `running`, `completed`, `failed`, `not_assessable`. Reused so status chips and settle copy are shared |
| `attempt` | integer | bumped by regenerate |
| `settle_reason` | text, nullable | an `AssessmentEvalSettleReason` value |
| `prompt_version`, `opening_prompt_version` | integer, nullable | |
| `model_id`, `provider_slug` | text, nullable | what served it |
| `result` | jsonb `StoredApproach`, nullable | `{ skeleton, opening, narrative, narrativeFailed, droppedSentenceCount }` |
| `cost_nano_usd` | bigint, default 0 | |
| `error` | text, nullable | |
| `created_at`, `started_at`, `completed_at` | timestamp | |

- **Unique** on `(assessment_id, head_sha)`.
- Generated migration, no hand fix.

## Regenerate and the inspector

- **Regenerate:** for org managers, from the sheet's menu (same role check as eval re-run). `requestApproachRegeneration` resets the row, bumps `attempt`, and sends `assessment/approach.requested` with id `approach-${id}-${attempt}`. It reuses the frozen record and annotations, so only the opening check and the narrative re-run.
- **Inspector:** `eval-inspector.tsx` gets an Approach view showing:
  - the raw skeleton;
  - every prompt with its intent label and quote;
  - verifier drops;
  - the record's id, version and byte size.

## Validation

Lighter than [09](09-validation.md), because nothing is graded. It uses 09's fixture sessions, with two more hand labels per fixture: each unit's phase kind, and the decisions a reviewer would pick.

- **Deterministic (CI):** segmentation, phase kinds and decision candidates on the fixture records match the hand labels. A miss is a bug in the rule or the label.
- **`prompt_intent`:** ≥ 0.8 agreement with hand labels, `unclear` ≤ 0.15. It runs as a stage of `eval:chain`.
- **Contrast:** Careful, Rubber stamp, Prompt-perfect and Hand-coder produce visibly different strips, and their headlines name what differs.
- **Descriptive:** zero evaluative terms survive the verifier across 3× runs of every fixture. Headlines on 3× runs agree on the phases they name.
- **Readability:** a hand read of every fixture's sheet. Each claim checked against its chips, and none found false.

## Constants and enums

- **Constants:** in `src/lib/constants/approach.ts`: `APPROACH_MIN_UNIT_MS`, `APPROACH_MAX_UNITS`, `APPROACH_BUILD_MIN_LINES`, `APPROACH_ABANDONED_MIN_LINES`, `APPROACH_HAND_STRETCH_MIN_LINES`, `APPROACH_MAX_DECISION_CANDIDATES`, `APPROACH_EVALUATIVE_TERMS`, `APPROACH_PROMPT_VERSION`, `APPROACH_OPENING_PROMPT_VERSION`, phase-kind labels.
- **Inngest event names:** in `src/lib/constants/inngest-events.ts`.
- **Enums:** in `src/lib/enums/approach.ts`: `ApproachPhaseKind`, TS-only. `AssessmentDetailSection` gains `Approach = "approach"`.

## Later, not in this series

- Phase bands behind the recording scrubber's markers.
- A copilot read tool for Approach ("how did Priya approach the payments brief?").
- Comparing strips across a role's candidates.

## Open questions

1. **Working with AI.** That card's habit stats (prompts, plan-mode prompts, diff review, interrupts) overlap with "How they asked" and the first-minutes facts. Fold it into Approach once both are live, or keep both? The recommendation is to fold, after recruiters have used Approach.

## Done when

- A dev timed assessment with footage produces a completed Approach. The strip, first minutes, plan, decisions and limits all render, and every chip resolves and every Watch button lands inside its phase.
- A take-home produces one without the recording block, and with the take-home limit line.
- A hand-coder session produces an Approach from editor events and commits, not `not_assessable`.
- Regenerate re-runs only the opening check and the narrative, and builds no new record.
- A forced narrative failure still completes, from the skeleton.
- Unit tests:
  - `segmentWorkUnits`;
  - `assignPhaseKind` for every row of the rule table;
  - `listDecisionCandidates`;
  - `verifyApproachNarrative`, covering a bad citation, a missing unit, a bad quote and an evaluative term.
- Visual QA in light and dark mode.
