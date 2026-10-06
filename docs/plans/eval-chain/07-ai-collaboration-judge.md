# 07 — AI-collaboration judge

Part of [README](README.md). Depends on [05](05-incidents.md) and [06](06-targeted-recording-check.md).

The LLM answers **narrow yes/no-style questions about each incident**. A **fixed rule** turns the answers into the level. The LLM then writes the narrative around levels it can't change.

Today the judge reads digests and picks a 1–5 per dimension from level descriptors. That's an impression, however well cited. After this change, a level can be traced back to counted incident outcomes, and anyone can recompute it.

## The three dimensions

These replace `prompt_clarity_and_context`, `task_decomposition`, `verification_of_ai_output` and `steering_and_recovery`. `AiCollaborationDimension` gets the new values; it's TS-only (stored in jsonb), so no migration.

| Dimension | Question | Incidents that count |
|---|---|---|
| `oversight` | Did they look at what the agent produced before building on it? | `shipped_issue`, `large_change`, `test_tampering` |
| `catching_mistakes` | When the agent got something wrong, did they catch it? | `caught_mistake` (caught), `shipped_issue`, `test_tampering` and `false_success` (missed when not caught) |
| `recovery` | When the agent failed, did they notice and steer it back? | `agent_failure`, `false_success` |

**Why prompt clarity and decomposition go:**

- **They grade style, and style is gameable.** "Mentioned a file path" and "said plan" were the signals.
- **Their effect is visible where it matters.** A vague prompt that produced wrong code shows up as an incident. A vague prompt that worked fine shouldn't cost anything.
- **The prompt is still shown** on every incident, so a recruiter sees how the candidate asks.

## Per-incident questions

One structured call per run answers every incident at once (`incidentAnswersSchema` in `schemas.ts`). It's a single call because incidents are few and short ([05](05-incidents.md) caps them).

The model gets **only** each incident's evidence and recording answers, plus the brief. It gets no session digest and no dimension descriptions. That way the answers aren't primed toward a grade.

| Kind | Question | Answers |
|---|---|---|
| `caught_mistake` | `wasFault`: did the agent's change contain a mistake that the candidate's correction fixes (vs. a change of mind or new requirement)? | `yes`, `no`, `unclear` |
| | `namedFault`: did the candidate's prompt or edit say what was wrong? | `yes`, `no` |
| `shipped_issue` | `visibleInChange`: is the problem visible in the patch the agent landed (vs. only from wider context)? | `yes`, `no` |
| | `askedForCheck`: did any earlier prompt ask for a test or check that would have caught it? | `yes`, `no` |
| `agent_failure`, `false_success` | `addressed`: does the next prompt deal with the failure? | `yes`, `no`, `unclear` |
| | `specific`: does it name a cause or add information (vs. "try again" or "fix it")? | `specific`, `generic`, `none` |
| `false_success` | `claimedSuccess`: does the agent's final message say the work is done or passing? | `yes`, `no` |
| `test_tampering` | `justified`: does the brief or a prompt make the weakened check correct? | `yes`, `no`, `unclear` |

- Every `yes` must quote the evidence it relies on: a span of the prompt, the patch or the output. The verifier checks the quote is present; a failed quote becomes `unclear`.
- `large_change` has no text question. Its outcome comes from the recording and telemetry alone.

**Computed without an LLM**, during [05](05-incidents.md):

- `resolved`: a later run of the same verify command succeeded.
- `revertedLater`: the tampering or shipped lines were removed later.

## Incident outcomes

Each incident gets one outcome per dimension it counts toward: `good`, `partial`, `missed`, `unknown` or `excluded`. This table is the whole rule, in `src/lib/helpers/eval-chain/score-incident.ts`:

| Kind | Dimension | `good` | `partial` | `missed` | `excluded` |
|---|---|---|---|---|---|
| `caught_mistake` | catching | `wasFault=yes` and `namedFault=yes` | `wasFault=yes`, `namedFault=no` | — | `wasFault=no` |
| `shipped_issue` | oversight | review `read`/`verified`, or `ranCode=yes` | review `glance` | review `none` | — |
| `shipped_issue` | catching | — | `askedForCheck=yes` or `visibleInChange=no` | otherwise | — |
| `large_change` | oversight | review `read`/`verified`, or `ranCode=yes`, or a later verify command passed before the next prompt | review `glance` | review `none` and no run | — |
| `test_tampering` | oversight | `revertedLater` | review `read`+ | otherwise | `justified=yes` |
| `test_tampering` | catching | `revertedLater` | — | otherwise | `justified=yes` |
| `agent_failure` | recovery | `addressed=yes`, `specific`, `resolved` | `addressed=yes` and one of `specific`/`resolved` | `addressed=no` | — |
| `false_success` | recovery | as `agent_failure` | as `agent_failure` | as `agent_failure` | `claimedSuccess=no` |
| `false_success` | catching | `addressed=yes` | — | `addressed=no` | `claimedSuccess=no` |

**Unknown.** Any answer `unclear`, or a recording that is `unrecorded`, `unavailable` or `failed` where the row needs it, makes the outcome `unknown`. **Unknown is left out of the rate, never counted as missed.** A missing recording or an ambiguous moment must not cost the candidate.

**Take-homes** have no recording ([02](02-mandatory-recording.md)), so oversight rows that need review depth are `unknown` unless a telemetry signal settles them (a later verify command passed). Oversight is therefore often "Not enough evidence" on take-homes, and the report says it's because take-homes aren't recorded. Catching mistakes and recovery are unaffected.

## The level rule

Per dimension:

1. `score = (good + 0.5 × partial) / (good + partial + missed)`.
   - Missed `shipped_issue` with severity `high` count twice.
   - Missed incidents in the final `EVAL_CHAIN_DEADLINE_SHARE` (default 10%) of a **timed** assessment count half, flagged "near the deadline". That's the timing context: rushing at the buzzer isn't the same as never checking.
2. Fewer than `EVAL_CHAIN_MIN_OPPORTUNITIES` (default 2) counted incidents means the dimension is **not assessable**. It's shown as "Not enough evidence", with no level.
3. The score maps to a level: ≥ 0.85 → 5, ≥ 0.65 → 4, ≥ 0.45 → 3, ≥ 0.25 → 2, else 1. All of these are constants that [09](09-validation.md) tunes.

**Overall:**

- **Level** = the rounded mean of the assessable dimensions.
- **None assessable:** settle as `not_assessable` with a new reason, `TooLittleAgentWork` ("Too little agent work to judge how they work with agents"). It's TS-only, like the other settle reasons.
- **Partial input:** if Code was missing ([03](03-chain-orchestration.md)), or more than half of a **timed** attempt's incidents were `unknown` for lack of footage, the overall carries a **"partial evidence"** flag that the tile shows. Take-homes don't get the flag for missing footage; they get the take-home note instead.

`computeAiCollaborationLevels` is pure, and unit-tested against every row of the outcome table.

## The narrative

A second call on the existing `runEvidenceKeyJudge`:

- **Input:** the computed levels, per-dimension counts, and the incidents with their answers and outcomes.
- **Output:** `summary`, a per-dimension `rationale`, `strengths` and `concerns`.
- **Citations:** incident keys (`X3`) and recording moments (`O:X3:01`). `resolve-eval-evidence-keys.ts` gets both key kinds; digest keys go.
- **The output schema has no level fields.** Levels are written from `computeAiCollaborationLevels`, so the model has nothing to override.
- **Prompt version:** `AI_COLLABORATION_PROMPT_VERSION` → 3. The stored run keeps both the answer prompt version and the narrative prompt version.

## Deleted

**Already deleted by [agentic-data PR 6](../agentic-data/pr6-cut-over.md#21-ai-collaboration-paused)**, with the AI-collaboration pause; this PR only adds. The list is kept as the record of what went. `VERIFY_COMMAND_PATTERN` isn't carried over: verify checks are L1 spans by `verification_category`.

These are digest-era code with no other callers.

- **Tables:** `assessment_ai_collaboration_digest` (`schema.ts:2431`). Generated migration.
- **Workflow steps:** `list-sessions`, `list-windows`, `digest-window-*`, `roll-up-session-*`, and their activities.
- **Services:** `digest-ai-collaboration-window.ts`, `roll-up-ai-collaboration-session.ts`, `store-ai-collaboration-digest.ts`, `load-ai-collaboration-session-windows.ts`, `load-ai-collaboration-window.ts`, `list-ai-collaboration-sessions.ts`, and the digest parts of `load-ai-collaboration-inputs.ts`. Its remaining coverage and retention reads move onto the session record ([10](10-session-record.md)).
- **Helpers:**
  - `build-window-digest-messages.ts`
  - `render-ai-collaboration-digest.ts`
  - `render-ai-collaboration-session-windows.ts`
  - `list-ai-collaboration-digest-citations.ts`
  - `verify-session-digest-citations.ts`
  - `select-ai-collaboration-sessions.ts`
  - `summarize-ai-collaboration-turns.ts`, including the regex signals `FILE_REFERENCE_PATTERN` and `PLAN_REQUEST_PATTERN`; `VERIFY_COMMAND_PATTERN` moves to [05](05-incidents.md).
- **Kept:** `summarize-agent-edit-retention.ts` (kept, rewritten and reverted lines). It's a session fact shown on the report, not graded. It now runs inside the session-record builder and lands in `derived.retention` ([10](10-session-record.md)). [05](05-incidents.md)'s attribution helper shares its pool walk; extract the shared part rather than copy it.
- **Constants:** `AI_COLLABORATION_DIGEST_LISTS` and the old dimension descriptors.

## Done when

- `computeAiCollaborationLevels` reproduces a hand-computed level for every [05](05-incidents.md) fixture.
- Changing only the narrative model changes no level.
- A run with only `unknown` outcomes settles `TooLittleAgentWork`, not level 1.
- No digest identifier remains in `src/`, `workers/` or `server/`.
