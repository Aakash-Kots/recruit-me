# 05 — Outcomes report

Part of [README](README.md). Depends on [04](04-grading.md).

Where a recruiter sees whether the submission hit the company's goal, and which profile its Code level came from.

**Status.** The Outcomes card and sheet shipped in PR 1. PR 4 adds the profile line on the Code tab and the inspector additions. Role-level columns, cohort views, the person page and copilot reads are planned in [evals-v2](../evals-v2/README.md) as ranking and the candidate report, where the Outcomes card becomes the Outcome eval's report.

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
  - the verdict pill;
  - the rationale;
  - citation chips, using the existing code-line citation renderer.
- The renderer is generic over verdict rows, so simulation must-dos can use it later.

### Code tab

- A line under the tile title: **Graded as Bug fix**, with the profile version in the inspector.
- Dimensions, radar axes and descriptors come from the run's stored profile ([02](02-eval-profiles.md)).

### Eval inspector

`eval-inspector.tsx` shows the profile key and version, the rendered `<reference>` and `<success_criteria>` blocks, and the raw criteria verdicts before verification.

Every page touched keeps a page-shaped `loading.tsx`. The Outcomes sheet gets a skeleton of grouped rows.

## Moved to evals-v2

Not built in this series:

- the Outcomes column on the Candidates tab and role candidates list, and the Insights per-criterion hint: replaced by evals-v2 [Ranking](../evals-v2/README.md#ranking)'s cohort view;
- the Outcomes line on the person page: replaced by the [Candidate report](../evals-v2/README.md#candidate-report);
- the copilot's `get_assessment_outcomes`: the copilot reads Outcome eval results once that eval exists;
- check output in the sheet: Outcome's evidence (the commands it ran and their output) replaces it.

## What the candidate sees

Only the criteria text, before and during the attempt ([03](03-success-criteria.md)). Never verdicts.

## Done when

- A completed review with criteria shows the card, sheet and Code-tab profile line; every citation chip opens the cited lines.
- A no-criteria assessment shows the empty variant, and the manager link opens the Criteria step.
- Visual QA in light and dark mode.
