import type { AssessmentBriefStatus } from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One criterion of the rubric every new brief is seeded with. */
export type DefaultRubricCriterion = {
  title: string;
  description: string;
  weight: number;
};

// The company name is interpolated at render rather than stored, so one entry
// serves every workspace.
/** One version of what a candidate is told the company will and will not see. */
export type AssessmentVisibilityDisclosure = {
  version: number;
  seen: readonly string[];
  notSeen: readonly string[];
};

/** What GitHub says about a repository offered as a template. */
export type TemplateRepositoryCheck = {
  /** GitHub's own casing, which is what provisioning must later call. */
  fullName: string;
  ownerLogin: string;
  isPrivate: boolean;
  defaultBranch: string;
};

/** One rubric criterion as the editor and the score sheets render it. */
export type RubricCriterionView = {
  id: string;
  title: string;
  description: string;
  weight: number;
  position: number;
  /** The weight as a fraction of the rubric's total, between 0 and 1. */
  weightShare: number;
};

/** One brief as the list page renders it. */
export type AssessmentBriefSummary = {
  id: string;
  title: string;
  status: AssessmentBriefStatus;
  expectedHours: number;
  deadlineDays: number;
  stackTags: string[];
  templateRepositoryFullName: string | null;
  version: number;
  criterionCount: number;
  /** Null until the brief has been issued at least once; editing then versions. */
  firstIssuedAt: Date | null;
  updatedAt: Date;
};

/** Everything the brief editor and the candidate preview read. */
export type AssessmentBriefDetail = {
  brief: AssessmentBriefSummary;
  body: string;
  criteria: RubricCriterionView[];
};
