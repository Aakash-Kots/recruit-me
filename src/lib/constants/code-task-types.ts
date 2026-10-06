import { CodeTaskType } from "@/lib/enums/assessments";
import { SuccessCriterionPriority } from "@/lib/enums/success-criteria";
import type { RoleAssessmentSuccessCriterion } from "@/lib/schemas";
import type { CodeTaskTypePolicy } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Data only: services switch on the type exhaustively where behaviour differs.
/** What each code task type needs and how the wizard and the reviewer describe it. */
export const CODE_TASK_TYPE_POLICIES: Readonly<
  Record<CodeTaskType, CodeTaskTypePolicy>
> = {
  [CodeTaskType.Greenfield]: {
    label: "Build from scratch",
    description:
      "The candidate builds a feature or small app with little or no starting code.",
    requirementHint: "Works with an empty repository or a starter",
    needsTemplateRepository: false,
    needsReference: false,
    promptDescription:
      "The candidate was asked to build a feature or small app with little or no starting code.",
  },
  [CodeTaskType.ExtendCodebase]: {
    label: "Extend a codebase",
    description:
      "The candidate adds a feature to an existing, non-trivial codebase.",
    requirementHint: "Needs a starter repository to extend",
    needsTemplateRepository: true,
    needsReference: false,
    promptDescription:
      "The candidate was asked to add a feature to an existing codebase, fitting its conventions.",
  },
  [CodeTaskType.BugFix]: {
    label: "Fix a bug",
    description:
      "The candidate finds and fixes planted bugs from a symptom report.",
    requirementHint: "Needs a starter repository with the bug planted in it",
    needsTemplateRepository: true,
    needsReference: true,
    promptDescription:
      "The candidate was asked to find and fix planted bugs from a symptom report.",
  },
  [CodeTaskType.Refactor]: {
    label: "Refactor",
    description:
      "The candidate improves the structure of working code without changing what it does.",
    requirementHint: "Needs a starter repository with the code to refactor",
    needsTemplateRepository: true,
    needsReference: true,
    promptDescription:
      "The candidate was asked to improve the structure of working code without changing its behaviour.",
  },
  [CodeTaskType.Performance]: {
    label: "Make it faster",
    description:
      "The candidate improves a measured property: latency, throughput or memory.",
    requirementHint: "Needs a starter repository with the slow code",
    needsTemplateRepository: true,
    needsReference: true,
    promptDescription:
      "The candidate was asked to improve a measured property of existing code, such as latency, throughput or memory.",
  },
  [CodeTaskType.General]: {
    label: "General",
    description: "Anything that doesn't fit the other types.",
    requirementHint: "Works with an empty repository or a starter",
    needsTemplateRepository: false,
    needsReference: false,
    promptDescription: "A general coding task.",
  },
};

// Every type outside production; production waits on each type's fixtures.
/** The task types the setup wizard and the copilot can create, General first as the default. */
export const CODE_TASK_TYPES_AVAILABLE: readonly CodeTaskType[] =
  process.env.NODE_ENV === "production"
    ? [CodeTaskType.General]
    : [
        CodeTaskType.General,
        CodeTaskType.Greenfield,
        CodeTaskType.ExtendCodebase,
        CodeTaskType.BugFix,
        CodeTaskType.Refactor,
        CodeTaskType.Performance,
      ];

/** Most planted bugs one bug-fix reference can describe. */
export const CODE_TASK_MAX_BUGS = 3;

/** Longest one free-text field of a grader reference can be. */
export const CODE_TASK_REFERENCE_TEXT_MAX_CHARS = 2_000;

/** Longest one command in a grader reference can be. */
export const CODE_TASK_REFERENCE_COMMAND_MAX_CHARS = 500;

/** Longest one list entry in a grader reference can be, such as a design point. */
export const CODE_TASK_REFERENCE_ITEM_MAX_CHARS = 240;

/** Most entries one list in a grader reference can hold. */
export const CODE_TASK_REFERENCE_LIST_MAX = 8;

/** Prefix of the short ids pinned bugs get, so the first is `B1`. */
export const CODE_TASK_BUG_ID_PREFIX = "B";

// Judged only, and never quoting the reference: candidates see every criterion.
/** The criteria each task type offers as one-click starters. */
export const SUCCESS_CRITERIA_STARTERS: Readonly<
  Record<CodeTaskType, readonly RoleAssessmentSuccessCriterion[]>
> = {
  [CodeTaskType.BugFix]: [
    {
      text: "The reported symptom no longer occurs",
      priority: SuccessCriterionPriority.Must,
    },
    {
      text: "A test reproduces the bug and now passes",
      priority: SuccessCriterionPriority.Must,
    },
    {
      text: "No unrelated behaviour changes",
      priority: SuccessCriterionPriority.Should,
    },
  ],
  [CodeTaskType.Refactor]: [
    {
      text: "Existing tests are kept and not weakened",
      priority: SuccessCriterionPriority.Must,
    },
    {
      text: "No public interface changes",
      priority: SuccessCriterionPriority.Should,
    },
  ],
  [CodeTaskType.Performance]: [
    {
      text: "Results are unchanged for the same inputs",
      priority: SuccessCriterionPriority.Must,
    },
    {
      text: "The change targets the slow path, not unrelated code",
      priority: SuccessCriterionPriority.Should,
    },
  ],
  [CodeTaskType.ExtendCodebase]: [
    {
      text: "The feature works through the existing entry points",
      priority: SuccessCriterionPriority.Must,
    },
    {
      text: "New code follows the codebase's existing patterns",
      priority: SuccessCriterionPriority.Should,
    },
  ],
  [CodeTaskType.Greenfield]: [],
  [CodeTaskType.General]: [],
};
