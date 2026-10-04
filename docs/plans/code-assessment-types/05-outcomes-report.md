# 05 — Outcomes report

Part of [README](README.md). Depends on [04](04-grading.md). Reads [06](06-check-runner.md)'s results for checked criteria.

Where a recruiter sees whether the submission hit the company's goal, and which profile its Code level came from.

## Assessment detail page

### Outcomes card

A new answer card on the overview board, first in order. `AssessmentDetailSection` gains `Outcomes = "outcomes"`, and the code kind policy's `detailSections` lists it first.

- **Answer line:** "4 of 5 must-haves met", or "All must-haves met".
- **Pills:** one per priority that has criteria: `must 4/5` · `should 2/3` · `nice 0/1`. Only `met` counts toward the number; a `partly_met` adds a partial marker to its pill ("must 4/5 · 1 partly").
- **Variants:**
  - pending: "Ready when the code review finishes";
  - no criteria: "No success criteria were set for this assessment." Org managers also see "Add criteria for future candidates", linking to the Criteria step;
  - review failed: the Code run's status note.
- `unverified` verdicts are counted separately: "1 couldn't be verified".

### Outcomes sheet (`?section=outcomes`)

- **Grouped by priority**, in authored order.
- **Each row:**
  - the criterion text;
  - a visibility mark when grader-only ("Hidden from the candidate");
  - a check kind chip: "Judged by the reviewer" or "Checked by a command";
  - the verdict pill;
  - the rationale;
  - citation chips, using the existing code-line citation renderer;
  - for checked criteria: the command, the outcome, the duration, and the output tail (collapsed, rendered as untrusted text in a monospace block).
- **"How this happened"**, once the eval chain links a missed must-have to an incident ([04](04-grading.md)): a link to it.
- The renderer is generic over verdict rows, so simulation must-dos can use it later.

### Code tab

- A line under the tile title: **Graded as Bug fix**, with the profile version in the inspector.
- Dimensions, radar axes and descriptors come from the run's stored profile ([02](02-eval-profiles.md)).
- A small **Checks** strip when a check run exists: "5 passed · 1 failed", linking to the Outcomes sheet.

### Eval inspector

`eval-inspector.tsx` shows the profile key and version, the rendered `<reference>` and `<success_criteria>` blocks, the raw criteria verdicts before verification, and the check run's raw results.

Every page touched keeps a page-shaped `loading.tsx`. The Outcomes sheet gets a skeleton of grouped rows.

## Role level

- **Candidates tab** on the assessment page, and the role candidates list: an **Outcomes** column, `must 4/5`, sortable through the existing `?sort=` (a new `RoleCandidateSort` member).
- **Insights tab** (A2 brief insights): per-criterion results across submitted candidates as a stacked met / partly / missed bar. A criterion missed by ≥ 90% or met by ≥ 95% of at least 5 candidates gets a hint: "Almost no one meets this. It may be unclear in the brief, or too large for the time limit." This is how companies learn to write better criteria.

## Person page

The candidate's current assessment block gains the Outcomes line beside the Code level, with the task type label.

## Copilot

- New read tool `get_assessment_outcomes({ assessmentId })` in `build-assessment-tools.ts`: the criteria, verdicts, rationales and check outcomes, with entity pills.
- `compare` includes the Outcomes line, and notes when the compared assessments have different task types ([02](02-eval-profiles.md)).

## What the candidate sees

Only the candidate-visible criteria text, before and during the attempt ([03](03-success-criteria.md)). Never verdicts, grader-only criteria or check output.

## Done when

- A completed review with criteria shows the card, sheet, Code-tab profile line and Candidates column; every citation chip opens the cited lines.
- A no-criteria assessment shows the empty variant, and the manager link opens the Criteria step.
- The Insights hint appears on a seeded role with a criterion nobody met.
- `get_assessment_outcomes` returns the same verdicts the sheet shows.
- Visual QA in light and dark mode.
