# Eval chain — code first, then how they worked with the agent

Plan series for making the technical-assessment evals **trustworthy**: every score is backed by a concrete thing that happened, not a model's impression of a transcript.

Docs are organised by moving piece, not by PR. The PR split is in [pr-plan.md](pr-plan.md).

## Why

Today's evals each run on their own, in parallel, and the agentic ones are weak:

- **`ai_collaboration` grades whether the right steps were visible, not what happened.** It never sees the code, so a candidate who writes long prompts and says "plan" scores well even if they ship a bug the agent wrote.
- **It can't see verification in own-harness**, the only environment we offer. A turn only counts as "checked" if the candidate's own diff view, command or save was captured. The hooks don't capture those, and tests the agent runs never count.
- **It summarises twice before judging.** Window digests are rolled up into session digests, the judge reads those, and the digest step is primed with the grading dimensions.
- **`observed_workflow` grades the same things from the recording**, so a recruiter can see two scores for one question that disagree.
- **Nothing is calibrated.** `scripts/eval/` has no ai_collaboration fixtures.

## The idea

Grade the code first. Then trace each problem back to the moment it was written and look at what the candidate was doing then. Also count the mistakes the agent made that the candidate **caught**, because those never show up in the final code.

```text
Submission
   │
   ├─► Engineering process ─────────────── independent, unchanged
   │
   ├─► Session record ──────── no AI. One frozen timeline of everything captured,
   │      │                    built once after telemetry settles; every analysis
   │      │                    of how they worked reads it (10)
   │      └─► Approach ─────── not an eval. How they went at the problem: phases,
   │                           plan, key decisions, how they asked (11)
   ▼
1. Code ──────────────────── finds issues in the submitted code, each with exact lines
   │                         + severity + confidence
   │   "code run finished"
   ▼
2. Build incidents ───────── no AI. Traces each issue's lines to who wrote them (agent
   │                         or candidate), when, and the prompt before. Adds the agent
   │                         mistakes the candidate caught, the agent failures, and
   │                         large agent changes
   ▼
3. Check the recording ───── Gemini watches only the minutes around each incident:
   │                         did they read the change, run something, or move on?
   ▼
4. Judge AI collaboration ── yes/no questions per incident → a fixed rule sets the level.
                             The LLM writes the narrative only.
```

Steps 2–4 are stages **inside the AI-collaboration run**. Only one hand-off crosses between evals: "the code run finished, so start AI collaboration". See [03](03-chain-orchestration.md).

**The session record** ([10](10-session-record.md)) is the shared input underneath. It's built with no LLM, and every item carries an evidence key, so incidents and Approach cite the same edits and prompts and can link to each other. Model-made labels that more than one analysis can reuse (the first is each prompt's intent) are stored beside it as **annotations**: narrow, categorical, quote-checked, and never inside the record itself.

**The incident** is the record that runs through steps 2–4. Each step adds to it, and the recruiter sees a list of incidents. Each one shows:

- the code;
- who wrote it;
- the prompt;
- what the candidate did, with a "watch this moment" link into the recording;
- the verdict.

## What the recruiter sees

| Tile | Today | After |
|---|---|---|
| **Code** | "Code quality" | renamed **Code**. Same review, plus a "how this happened" link from each issue to its incident |
| **AI collaboration** | 1–5 on prompt clarity, decomposition, verification and steering, judged from digests | 1–5 on **oversight**, **catching mistakes** and **recovery**, judged from incidents |
| **Engineering process** | commit history | unchanged |
| Observed workflow | its own score | **gone as a score.** The recording stays fully visible, and incidents cite moments in it |
| Runnability | listed, never built | **removed** |
| **Approach** | — | **new, not an eval**: an answer card and sheet showing how they went at the problem. A phase strip, the first minutes, the plan, key decisions and how they asked, all cited and descriptive, never scored ([11](11-approach.md)) |

## Docs

| Doc | Area |
|---|---|
| [01 — Eval catalog changes](01-eval-catalog-changes.md) | `code_quality` → `code`, remove `runnability`, retire `observed_workflow` as a score, and the one `assessment_eval` enum migration |
| [02 — Mandatory screen recording](02-mandatory-recording.md) | Recording always on for timed assessments (take-homes stay unrecorded), and how unrecorded work is handled |
| [03 — Chain orchestration](03-chain-orchestration.md) | The code → AI-collaboration hand-off, the "run finished" event, the rules for missing inputs, and re-run cascade and staleness |
| [04 — Code eval output contract](04-code-eval-output-contract.md) | What the code eval must output for the chain to work. **The other branch builds to this** |
| [05 — Incidents](05-incidents.md) | The incident record, line attribution, and the incident kinds and how each is found |
| [06 — Targeted recording check](06-targeted-recording-check.md) | Incident windows, the per-kind questions Gemini answers, `O:` moments, and the no-footage fallback |
| [07 — AI-collaboration judge](07-ai-collaboration-judge.md) | Per-incident questions, the three dimensions, the level rule, timing context, and what's deleted (digests) |
| [08 — Incident report UI](08-incident-report-ui.md) | The AI-collaboration report as an incident list, Jump to moment, incident markers on the recording, and code → incident links |
| [09 — Validation](09-validation.md) | How we know it's trustworthy: contrasting runs, repeatability, ablation, gaming probe, and the regression harness |
| [10 — Session record](10-session-record.md) | The shared, frozen, LLM-free timeline every analysis of the session reads; `D:` edit keys; annotations, starting with `prompt_intent` |
| [11 — Approach](11-approach.md) | The informative "how they approached it" section: work units, rule-set phase kinds, decision candidates, the opening on the recording, and the cited narrative |
| [PR plan](pr-plan.md) | How 01–11 ship: six build PRs and one validation PR, with scope, migration and post-merge state for each |

Where a doc and this README disagree, the doc wins.

## Sequencing

See [pr-plan.md](pr-plan.md). In short:

1. Catalog cleanup (01).
2. Mandatory recording (02), in parallel with 1.
3. Session record, chain and incidents (10, 03, 05, and the read side of 04).
4. Recording check + judge, behind a flag (06, 07).
5. Incident report UI (08).
6. Validation, then the flag comes off (09).
7. Approach (11), any time after 3, in parallel with 4–6.

## Decisions

| Decision | Status |
|---|---|
| Evals with dependencies run in sequence: code before AI collaboration | Decided 2026-10-01 |
| Mistakes the agent made that the candidate caught count **in their favour** | Decided 2026-10-01 |
| `observed_workflow` stops being a score; the recording becomes evidence inside AI collaboration. Recruiters still see the full recording, and incidents cite moments in it | Decided 2026-10-01 |
| Rename the eval `code_quality` → `code` (label "Code"). The **code review mechanism** keeps its name (`code-review` services, reviewer VM, `CODE_REVIEW_*`) | Decided 2026-10-01 (mechanism naming kept: proposed, see 01) |
| Remove `runnability` entirely; revisit later | Decided 2026-10-01 |
| Screen recording is mandatory for every **timed** code assessment; take-homes stay unrecorded and are judged on telemetry | Decided 2026-10-01 |
| Own-harness prompts are blocked while a timed attempt isn't recording, failing open ([02](02-mandatory-recording.md)) | Decided 2026-10-01 |
| Engineering process stays independent of the chain | Proposed |
| A shared session record underneath every analysis of how they worked. It's deterministic and LLM-free; reusable model labels are separate, narrow annotations ([10](10-session-record.md)) | Proposed 2026-10-01 |
| An informative Approach section, not an eval. Its structure is computed by fixed rules, and the LLM writes only the cited, descriptive words ([11](11-approach.md)) | Proposed 2026-10-01 |
| The AI-collaboration level is set by a fixed rule over per-incident answers, not by the LLM | Proposed |
| Bad code the **candidate** wrote counts in Code only, not against AI collaboration | Proposed (see 05) |
| The whole-recording phase timeline (recording-analysis 03) is dropped; only incident windows are watched | Proposed (see 06) |
| AI collaboration drops prompt clarity and decomposition; its dimensions are oversight, catching mistakes and recovery | Proposed (see 07) |
| A missing recording or an ambiguous answer makes an incident `unknown`, never `missed` | Proposed (see 07) |
| The new AI-collaboration level stays behind an internal flag until 09's checks pass | Proposed (see 09) |

## Open questions

1. **The enum migration** ([01](01-eval-catalog-changes.md)): it needs the generated SQL hand-fixed (`RENAME VALUE`, data cleanup), the same exception as migration 0067. Approve when we get there.
2. **Planted traps**: known-answer probes in starter repos (a test that's easy to weaken, a requirement agents usually miss). They're the strongest trust lever, but they need brief and repo authoring. Not in this series; [09](09-validation.md) notes where they'd plug in.
3. **Follow-up comprehension**: should the recorded follow-up ("explain or change the code the agent wrote") feed AI collaboration? Not in this series.
