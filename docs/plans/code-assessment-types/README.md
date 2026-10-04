# Code assessment types, eval profiles and success criteria

Plan series for making the **Code** eval measure the right thing for each assessment, and for letting a company say what success looks like so we can tell whether a submission hit the goal.

Docs are organised by moving piece, not by PR. The PR split is a separate step.

## Why

Today every code assessment is graded the same way:

- **One reviewer, one set of dimensions.** OpenCode reads the diff and grades structure and design, readability, error handling and testing (`CODE_EVAL_DIMENSIONS`). A bug-fix exercise and a greenfield build are judged on the same four questions, though they test different skills.
- **The reviewer only knows the brief's prose.** It gets the title, body, role, stack, format and environment (`render-code-review-assessment-context.ts`). It has no idea what the company actually wanted to see, or what the planted bug was.
- **Nothing says whether the goal was met.** The calibration rule "never mark down scope left unbuilt" is right for a quality score, but it means a submission that skipped the one thing the company cared about can still score 4.
- **Correctness is measured nowhere.** The reviewer has no shell, and runnability was removed.

## The idea

Three layers, each with one job, kept apart:

```text
Assessment (created by the company)
   │
   ├─ Task type ─────────── bug fix, refactor, greenfield … chosen once (01)
   │     └─ Reference ───── grader-only facts the type needs: the planted bug,
   │                        the behaviour to preserve, the benchmark (01)
   │
   └─ Success criteria ──── what must be true of a good submission, each
                            judged by the reviewer or checked by a command (03)

Grading (after submission)
   │
   ├─ Check runner ───────── runs the company's commands and the profile's
   │                         checks against the head, in a sandbox (06)
   ▼
   Code review ───────────── the task type's profile sets the dimensions,
                             procedure and calibration; the reviewer grades
                             quality AND gives a verdict per criterion (02, 04)
   │
   ▼
   Two results ───────────── Code quality: 1–5, comparable across assessments
                             Outcomes: "4 of 5 must-haves met", with evidence (05)
```

- **Task type → profile.** The type picks a platform-authored **eval profile**: which four dimensions are graded, how the reviewer works through the submission, how it calibrates, and which automatic checks run. Companies choose a type; they never edit a profile.
- **Success criteria → Outcomes.** A short checklist the company writes. Each item gets a verdict (met, partly met, missed, not applicable) with citations, or a pass/fail from a command.
- **Quality and outcomes never mix.** Criteria don't move dimension levels, and dimension levels don't depend on criteria. That keeps the quality level meaning the same thing everywhere, and lets "unbuilt scope" be recorded honestly as a missed criterion instead of a lower score.

## What changes for each side

| Who | Today | After |
|---|---|---|
| **Company, creating** | Picks Coding task, writes a brief | Also picks a **task type**, fills the type's **reference** (grader-only), and writes **success criteria** (copilot can draft them) |
| **Candidate** | Sees the brief | Sees the brief plus the candidate-visible criteria ("What we'll check"). Never sees the reference or grader-only checks |
| **Reviewer** | Four fixed dimensions | The profile's four dimensions, procedure and calibration; the reference; criteria to judge; check results to read |
| **Recruiter** | One Code tile | Code tile labelled with its profile ("Graded as Bug fix"), plus a new **Outcomes** card and sheet |

## Docs

| Doc | Area |
|---|---|
| [01 — Task types](01-task-types.md) | The `CodeTaskType` enum, the six types, what each needs from the company (starter repo, reference), where it's chosen and pinned |
| [02 — Eval profiles](02-eval-profiles.md) | What a profile is, the dimension catalog, each type's four dimensions, procedure and calibration, the overall level, storage and versioning |
| [03 — Success criteria](03-success-criteria.md) | The criterion model, priority, judged vs checked, visibility and the fairness rule, starter sets, drafting, authoring UI, pinning |
| [04 — Grading](04-grading.md) | How the review prompt is assembled from profile + reference + criteria + checks, the criteria output contract, verification, and the hand-off to the eval chain |
| [05 — Outcomes report](05-outcomes-report.md) | The Outcomes card and sheet, the profile on the Code tab, role-level columns and insights, copilot reads, what the candidate sees |
| [06 — Check runner](06-check-runner.md) | Running company commands and profile checks against the head in a sandbox: grader material, baseline vs head, safety, storage, "Test checks" at authoring |
| [07 — Validation](07-validation.md) | Fixture repos per type, hand labels, accuracy and repeatability targets, gaming probes, and the gate that keeps an unvalidated type out of the wizard |

Where a doc and this README disagree, the doc wins.

## Relationship to other work

- **Code eval overhaul (branch `aakashqqnr6`).** Its audit found the model chooses the overall level and correctness is unmeasured. [02](02-eval-profiles.md) proposes a computed overall level and [06](06-check-runner.md) adds correctness through checks. The files overlap (`build-code-review-agent-prompt.ts`, `CODE_EVAL_DIMENSIONS`, `codeEvalAgentOutputSchema`), so agree ownership before building.
- **Eval chain ([eval-chain/04](../eval-chain/04-code-eval-output-contract.md)).** The `issues` contract is unchanged. [04](04-grading.md) adds one rule: a missed must-have criterion with citations is also emitted as an issue, so AI collaboration can trace it.
- **Timed assessments 04 and 05.** The requirements and auto-reviewer designs were parked when the rubric table was removed. This series supersedes them: criteria are the requirements, the profile is the baseline reviewer, and the check runner is the test runner.
- **Job simulations.** Simulation must-dos ([job-simulations/10](../job-simulations/10-call-evaluation.md)) use the same verdict values. The Outcomes UI is written so a simulation's must-dos can render in it later.

## Decisions

| Decision | Status |
|---|---|
| A code assessment has exactly one task type, chosen at creation and never changed | Proposed |
| Profiles are platform-authored and versioned; companies cannot edit dimensions or add their own | Proposed |
| Every profile grades exactly four dimensions | Proposed (see 02) |
| The overall Code level is computed from the profile's weights, not chosen by the model | Proposed, coordinate with `aakashqqnr6` |
| Success criteria are a checklist with verdicts, never a 1–5 scale, and never change the quality level | Proposed |
| Judged criteria are always visible to the candidate; only checked criteria may be grader-only | Proposed (see 03) |
| Assessments created before types are graded by the **General** profile, which is today's prompt unchanged | Proposed |
| A type is only offered in the wizard once its fixtures pass | Proposed (see 07) |

## Open questions

1. **Mixed tasks.** "Fix this bug, then add the feature" — one type per assessment (pick the primary, criteria cover the rest), or allow two? The recommendation is one.
2. **Criteria required to publish?** The recommendation is not required, but the Review step nudges when there are none, and the Outcomes card says so.
3. **Starter repo library.** Bug fix, refactor and performance need a starter repo with something planted in it. Do we ship templates per type and stack, or leave it to the company? Out of scope here; worth its own series.
4. **Cross-type comparison.** Overall levels share a scale but answer different questions. Should the copilot's compare and the person page warn when two assessments have different types? The recommendation is a one-line note, not a block.
