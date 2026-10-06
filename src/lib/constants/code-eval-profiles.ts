import { CODE_REVIEW_SCOPE_DIFF_PATH } from "@/lib/constants/code-review";
import { CodeDimension } from "@/lib/enums/assessment-evals";
import { CodeTaskType } from "@/lib/enums/assessments";
import type { CodeEvalProfile } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The tile radar, grid and scorecard assume four, and a fixed count stops a
// profile growing into a checklist.
/** How many dimensions every code eval profile grades. */
export const CODE_EVAL_PROFILE_DIMENSION_COUNT = 4;

// The bug-fix, refactor and performance tasks are defined by one piece of scope,
// so leaving it unbuilt is the miss being graded, not time running short.
const CORE_SCOPE_OVERRIDE =
  "so this overrides the rules against marking down unbuilt scope.";

// Weights and descriptors are first drafts; bump a profile's version whenever
// anything in it changes, so its earlier runs read as stale.
/** How the Code eval grades each task type: dimensions in weight order, procedure and calibration. */
export const CODE_EVAL_PROFILES: Readonly<
  Record<CodeTaskType, CodeEvalProfile>
> = {
  [CodeTaskType.General]: {
    version: 1,
    dimensions: [
      { key: CodeDimension.StructureAndDesign, weightPercent: 25 },
      { key: CodeDimension.Readability, weightPercent: 25 },
      { key: CodeDimension.ErrorHandling, weightPercent: 25 },
      { key: CodeDimension.Testing, weightPercent: 25 },
    ],
    procedure: `Start from ${CODE_REVIEW_SCOPE_DIFF_PATH}, the diff of what they changed, then read whole files, callers and tests to judge it in context.`,
    calibration: [],
    referenceGuide: [],
  },
  [CodeTaskType.Greenfield]: {
    version: 1,
    dimensions: [
      { key: CodeDimension.StructureAndDesign, weightPercent: 35 },
      { key: CodeDimension.ErrorHandling, weightPercent: 25 },
      { key: CodeDimension.Testing, weightPercent: 25 },
      { key: CodeDimension.Readability, weightPercent: 15 },
    ],
    procedure:
      "Start from the project layout and its entry points, then the core module, then the tests. Judge the shape they set up: dependencies, boundaries and where state lives.",
    calibration: [
      "Generated scaffolding (lockfiles, framework boilerplate, config) is context, not graded.",
    ],
    referenceGuide: [
      "Design points are what a strong design addresses. A different design that handles them counts.",
    ],
  },
  [CodeTaskType.ExtendCodebase]: {
    version: 1,
    dimensions: [
      { key: CodeDimension.FitWithCodebase, weightPercent: 35 },
      { key: CodeDimension.Testing, weightPercent: 25 },
      { key: CodeDimension.ChangeFootprint, weightPercent: 20 },
      { key: CodeDimension.ErrorHandling, weightPercent: 20 },
    ],
    procedure:
      "Before judging, read the existing code around each area the diff touches and note its conventions; then read the diff against them.",
    calibration: [
      "Following an existing convention you would not have chosen is fit, not a flaw.",
      "Changing existing code is fine when the feature needs it. Judge how much was changed under change footprint.",
    ],
    referenceGuide: [
      "Conventions and expected areas are where to look first. A change elsewhere that fits the codebase is fine.",
    ],
  },
  [CodeTaskType.BugFix]: {
    version: 1,
    dimensions: [
      { key: CodeDimension.Diagnosis, weightPercent: 40 },
      { key: CodeDimension.RegressionProtection, weightPercent: 30 },
      { key: CodeDimension.ChangeFootprint, weightPercent: 20 },
      { key: CodeDimension.Readability, weightPercent: 10 },
    ],
    procedure:
      "Start at each bug's location in <reference>, then find where the diff changes behaviour on that path, then look for a test that reproduces it.",
    calibration: [
      "A fix in a different place that removes the same root cause is a full fix.",
      "A catch, guard, retry or special case that hides the symptom is a patch, however tidy.",
      `A bug left unfixed lowers diagnosis and regression protection. Fixing the bugs is the task, ${CORE_SCOPE_OVERRIDE}`,
    ],
    referenceGuide: [
      "Each [Bn] is one planted bug. Grade diagnosis and regression protection against every one of them.",
    ],
  },
  [CodeTaskType.Refactor]: {
    version: 1,
    dimensions: [
      { key: CodeDimension.BehaviourPreservation, weightPercent: 40 },
      { key: CodeDimension.DesignImprovement, weightPercent: 35 },
      { key: CodeDimension.Readability, weightPercent: 15 },
      { key: CodeDimension.Testing, weightPercent: 10 },
    ],
    procedure:
      "Start from the diff's removed lines: list what the old code did, including edge cases it handled implicitly, then check each one survives in the new code.",
    calibration: [
      "Renames and moves alone are not design improvement. Never reward a larger diff.",
      "Changed behaviour is a preservation flaw even when the new behaviour seems better.",
      `A smell left in place lowers design improvement. Removing it is the task, ${CORE_SCOPE_OVERRIDE}`,
    ],
    referenceGuide: [
      "The behaviour to preserve is what behaviour preservation is graded against. The smell is what design improvement is graded against.",
    ],
  },
  [CodeTaskType.Performance]: {
    version: 1,
    dimensions: [
      { key: CodeDimension.PerformanceImprovement, weightPercent: 40 },
      { key: CodeDimension.PerformanceTradeoffs, weightPercent: 25 },
      { key: CodeDimension.BehaviourPreservation, weightPercent: 25 },
      { key: CodeDimension.Readability, weightPercent: 10 },
    ],
    procedure:
      "Start at the slow path <reference> names, then the diff's changes to it, then any benchmark or measurement the candidate added.",
    calibration: [
      "You cannot run the code. Judge the improvement by what the change does to the work on the slow path.",
      "A README or comment claiming a speed-up is a claim; a benchmark in the repository is evidence.",
      `A slow path left untouched lowers performance improvement. Speeding it up is the task, ${CORE_SCOPE_OVERRIDE}`,
    ],
    referenceGuide: [
      "The metric, baseline and target say which path matters and how much faster counts.",
    ],
  },
};
