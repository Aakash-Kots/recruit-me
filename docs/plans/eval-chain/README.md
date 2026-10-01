# Eval chain — code first, then how they worked with the agent

Plan series for making the technical-assessment evals **trustworthy**: every score is backed by a concrete thing that happened, not a model's impression of a transcript.

Docs are organised by moving piece, not by PR. The PR split comes later.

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

Where a doc and this README disagree, the doc wins.

## Sequencing

- **01 and 02 are independent** of the chain and of each other, and can land first. 01 owns the series' trickiest migration.
- **04 is built on the code-eval branch.** 05 depends on it for shipped-issue incidents. Everything else in 05 (caught edits, failures, large changes) can be built and tested before 04 lands.
- **03 → 05 → 06 → 07 → 08** is the chain itself. 03 and 05 can be built in parallel.
- **09 gates showing the new AI-collaboration score to recruiters.** Its fixtures can be recorded as soon as 02 lands.

## Decisions

| Decision | Status |
|---|---|
| Evals with dependencies run in sequence: code before AI collaboration | Decided 2026-10-01 |
| Mistakes the agent made that the candidate caught count **in their favour** | Decided 2026-10-01 |
| `observed_workflow` stops being a score; the recording becomes evidence inside AI collaboration. Recruiters still see the full recording, and incidents cite moments in it | Decided 2026-10-01 |
| Rename the eval `code_quality` → `code` (label "Code"). The **code review mechanism** keeps its name (`code-review` services, reviewer VM, `CODE_REVIEW_*`) | Decided 2026-10-01 (mechanism naming kept: proposed, see 01) |
| Remove `runnability` entirely; revisit later | Decided 2026-10-01 |
| Screen recording is mandatory for every **timed** code assessment; take-homes stay unrecorded and are judged on telemetry | Decided 2026-10-01 |
| Engineering process stays independent of the chain | Proposed |
| The AI-collaboration level is set by a fixed rule over per-incident answers, not by the LLM | Proposed |
| Bad code the **candidate** wrote counts in Code only, not against AI collaboration | Proposed (see 05) |
| The whole-recording phase timeline (recording-analysis 03) is dropped; only incident windows are watched | Proposed (see 06) |
| AI collaboration drops prompt clarity and decomposition; its dimensions are oversight, catching mistakes and recovery | Proposed (see 07) |
| A missing recording or an ambiguous answer makes an incident `unknown`, never `missed` | Proposed (see 07) |
| The new AI-collaboration level stays behind an internal flag until 09's checks pass | Proposed (see 09) |

## Open questions

1. **Off-camera work in timed assessments** ([02](02-mandatory-recording.md)): should own-harness prompts be blocked while no recording is live, or only flagged as unrecorded work?
2. **The enum migration** ([01](01-eval-catalog-changes.md)): it needs the generated SQL hand-fixed (`RENAME VALUE`, data cleanup), the same exception as migration 0067. Approve when we get there.
3. **Planted traps**: known-answer probes in starter repos (a test that's easy to weaken, a requirement agents usually miss). They're the strongest trust lever, but they need brief and repo authoring. Not in this series; [09](09-validation.md) notes where they'd plug in.
4. **Follow-up comprehension**: should the recorded follow-up ("explain or change the code the agent wrote") feed AI collaboration? Not in this series.
