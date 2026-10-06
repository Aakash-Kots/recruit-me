# Code assessment types, eval profiles and success criteria

Plan series for making the **Code** eval measure the right thing for each assessment, and for letting a company say what success looks like.

Docs are organised by moving piece, not by PR. The PR split is a separate step.

**Scope.** This series ends at PR 4 (task types and profiles). Correctness, criterion grading after PR 4, validation, ranking and the candidate report are planned in [evals-v2](../evals-v2/README.md), which replaces the check runner, hidden tests, role-level outcomes and fixture validation this series first proposed.

## Why

Today every code assessment is graded the same way:

- **One reviewer, one set of dimensions.** OpenCode reads the diff and grades structure and design, readability, error handling and testing (`CODE_EVAL_DIMENSIONS`). A bug-fix exercise and a greenfield build are judged on the same four questions, though they test different skills.
- **The reviewer only knows the brief's prose.** It gets the title, body, role, stack, format and environment (`render-code-review-assessment-context.ts`). It has no idea what the company actually wanted to see, or what the planted bug was.
- **Nothing says whether the goal was met.** The calibration rule "never mark down scope left unbuilt" is right for a quality score, but it means a submission that skipped the one thing the company cared about can still score 4.

## The idea

Three layers, each with one job, kept apart:

```text
Assessment (created by the company)
   │
   ├─ Task type ─────────── bug fix, refactor, greenfield … chosen once (01)
   │     └─ Reference ───── grader-only facts the type needs: the planted bug,
   │                        the behaviour to preserve, the benchmark (01)
   │
   └─ Success criteria ──── what must be true of a good submission, shown
                            to the candidate (03)

Grading (after submission)
   │
   ▼
   Code review ───────────── the task type's profile sets the dimensions,
                             procedure and calibration; the reviewer grades
                             quality AND gives a verdict per criterion (02, 04)
   │
   ▼
   Two results ───────────── Code quality: 1–5, comparable across assessments
                             Outcomes: "4 of 5 must-haves met", with evidence (05)
```

- **Task type → profile.** The type picks a platform-authored **eval profile**: which four dimensions are graded, how the reviewer works through the submission and how it calibrates. Companies choose a type; they never edit a profile.
- **Success criteria → Outcomes.** A short checklist the company writes. Each item gets a verdict (met, partly met, missed, not applicable) with citations.
- **Quality and outcomes never mix.** Criteria don't move dimension levels, and dimension levels don't depend on criteria. That keeps the quality level meaning the same thing everywhere, and lets "unbuilt scope" be recorded honestly as a missed criterion instead of a lower score.
- **After this series**, evals-v2's Outcome eval takes over criterion verdicts and runs the submission, so "works" is measured, not read.

## What changes for each side

| Who | Before | After |
|---|---|---|
| **Company, creating** | Picks Coding task, writes a brief | Also picks a **task type**, fills the type's **reference** (grader-only), and writes **success criteria** (Suggest and the copilot can draft them) |
| **Candidate** | Sees the brief | Sees the brief plus the criteria ("What we'll check"). Never sees the reference |
| **Reviewer** | Four fixed dimensions | The profile's four dimensions, procedure and calibration; the reference; criteria to judge |
| **Recruiter** | One Code tile | Code tile labelled with its profile ("Graded as Bug fix"), plus the **Outcomes** card and sheet |

## Docs

| Doc | Area |
|---|---|
| [01 — Task types](01-task-types.md) | The `CodeTaskType` enum, the six types, what each needs from the company (starter repo, reference), where it's chosen and pinned |
| [02 — Eval profiles](02-eval-profiles.md) | What a profile is, the dimension catalog, each type's four dimensions, procedure and calibration, the overall level, storage and versioning |
| [03 — Success criteria](03-success-criteria.md) | The criterion model, priority, starter sets, drafting, authoring UI, pinning |
| [04 — Grading](04-grading.md) | How the review prompt is assembled from profile + reference + criteria, the criteria output contract and verification |
| [05 — Outcomes report](05-outcomes-report.md) | The Outcomes card and sheet, and the profile on the Code tab |

Where a doc and this README disagree, the doc wins. Where a doc and evals-v2 disagree, evals-v2 wins.

## PRs

| PR | What | Status |
|---|---|---|
| [1](pr1-success-criteria.md) | Success criteria end to end, judged by the reviewer; the Outcomes card | Merged (#191) |
| [2](pr2-suggest-and-lint.md) | Suggest criteria and the lint | Merged (#194) |
| [3](pr3-task-types.md) | Task types and the reference (01); the wizard gate `CODE_TASK_TYPES_AVAILABLE`; starter chips (03) | Merged (#200) |
| [4](pr4-eval-profiles.md) | Eval profiles and the computed level (02, the profile half of 04, the Code-tab line in 05) | Next |

Everything after PR 4 is evals-v2's [build order](../evals-v2/README.md#how-the-pieces-depend-on-each-other).

## Relationship to other work

- **Evals v2 ([README](../evals-v2/README.md)).** Its Outcome eval runs the submission in a sandbox and QAs each criterion, so it replaces the check runner and hidden tests, and takes criterion verdicts off the reviewer. Its validation section owns fixtures and the gate that adds a type to `CODE_TASK_TYPES_AVAILABLE`. Its ranking and candidate report replace the role-level outcomes this series first planned.
- **Code eval overhaul (branch `aakashqqnr6`).** Its audit found the model chooses the overall level and correctness is unmeasured. [02](02-eval-profiles.md) proposes a computed overall level, and evals-v2's Outcome measures correctness. The files overlap (`build-code-review-agent-prompt.ts`, `CODE_EVAL_DIMENSIONS`, `codeEvalAgentOutputSchema`), so agree ownership before building PR 4.
- **Eval chain ([eval-chain/04](../eval-chain/04-code-eval-output-contract.md)).** The `issues` contract is unchanged. A missed must-have reaches Steering as an Outcome-fed incident (evals-v2), not as a reviewer issue.
- **Timed assessments 04 and 05.** The requirements and auto-reviewer designs were parked when the rubric table was removed. This series and evals-v2 supersede them: criteria are the requirements, the profile is the baseline reviewer, and Outcome runs the tests.
- **Job simulations.** Simulation must-dos ([job-simulations/10](../job-simulations/10-call-evaluation.md)) use the same verdict values. The Outcomes UI is written so a simulation's must-dos can render in it later.

## Decisions

| Decision | Status |
|---|---|
| A code assessment has exactly one task type, chosen at creation and never changed | Proposed |
| Profiles are platform-authored and versioned; companies cannot edit dimensions or add their own | Proposed |
| Every profile grades exactly four dimensions | Proposed (see 02) |
| The overall Code level is computed from the profile's weights, not chosen by the model | Proposed, coordinate with `aakashqqnr6` |
| Success criteria are a checklist with verdicts, never a 1–5 scale, and never change the quality level | Shipped (PR 1) |
| Every criterion is shown to the candidate; there are no grader-only criteria or hidden tests | Decided (evals-v2) |
| Assessments created before types are graded by the **General** profile, which is today's prompt unchanged | Proposed |
| A type is only offered in the wizard once its fixtures pass | Proposed (evals-v2 [Validation](../evals-v2/09-validation.md)) |

## Open questions

1. **Mixed tasks.** "Fix this bug, then add the feature" — one type per assessment (pick the primary, criteria cover the rest), or allow two? The recommendation is one.
2. **Criteria required to publish?** The recommendation is not required, but the Review step nudges when there are none, and the Outcomes card says so.
3. **Starter repo library.** Bug fix, refactor and performance need a starter repo with something planted in it. Do we ship templates per type and stack, or leave it to the company? Out of scope here; worth its own series.
4. **Cross-type comparison.** Overall levels share a scale but answer different questions. Should the copilot's compare and the person page warn when two assessments have different types? The recommendation is a one-line note, not a block.
