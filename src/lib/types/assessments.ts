import type {
  AssessmentBriefStatus,
  AssessmentRepositoryStatus,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import type { GithubAccountType } from "@/lib/enums/github-app";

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

// The six milestone timestamps, exactly the set the disclosure promises the
// company can see. Null until the milestone is reached.
/** When each stage of an assessment happened. */
export type AssessmentMilestones = {
  invitedAt: Date;
  acceptedAt: Date | null;
  startedAt: Date | null;
  submittedAt: Date | null;
  completedAt: Date | null;
  closedAt: Date | null;
};

/** The provisioned repository as either dashboard renders it. */
export type AssessmentRepositoryView = {
  fullName: string;
  htmlUrl: string;
  defaultBranch: string;
  status: AssessmentRepositoryStatus;
};

/** One assessment as the business list and lead timeline render it. */
export type AssessmentSummary = {
  id: string;
  status: AssessmentStatus;
  briefId: string;
  briefTitle: string;
  candidateName: string;
  dueAt: Date | null;
  isOverdue: boolean;
  milestones: AssessmentMilestones;
  updatedAt: Date;
};

/** Everything the business assessment detail page reads. */
export type AssessmentBusinessDetail = {
  id: string;
  leadId: string;
  status: AssessmentStatus;
  briefTitle: string;
  briefVersion: number;
  candidateName: string;
  disclosureVersion: number | null;
  dueAt: Date | null;
  isOverdue: boolean;
  submissionPullRequestNumber: number | null;
  provisioningError: string | null;
  milestones: AssessmentMilestones;
  repository: AssessmentRepositoryView | null;
};

/** One assessment as the candidate list renders it. */
export type AssessmentCandidateSummary = {
  id: string;
  status: AssessmentStatus;
  workspaceName: string;
  briefTitle: string;
  dueAt: Date | null;
  isOverdue: boolean;
  invitedAt: Date;
};

// Never carries anything from the workspace side: not the lead, the stage,
// notes, or any score.
/** Everything the candidate assessment page reads. */
export type AssessmentCandidateDetail = {
  id: string;
  status: AssessmentStatus;
  workspaceName: string;
  briefTitle: string;
  briefBody: string;
  expectedHours: number;
  deadlineDays: number;
  dueAt: Date | null;
  isOverdue: boolean;
  /** The disclosure the candidate is shown before accepting. */
  disclosure: AssessmentVisibilityDisclosure;
  /** Whether the candidate has linked a GitHub account they can be invited with. */
  hasLinkedGithub: boolean;
  submissionPullRequestNumber: number | null;
  repository: AssessmentRepositoryView | null;
};

/** One open or merged pull request offered in the submission picker. */
export type AssessmentPullRequestOption = {
  number: number;
  title: string;
  isMerged: boolean;
  updatedAt: Date;
};

/** A proposed move between two assessment statuses. */
export type AssessmentTransition = {
  from: AssessmentStatus;
  to: AssessmentStatus;
};

/** The parts a deterministic assessment repository name is built from. */
export type BuildRepositoryNameInput = {
  briefTitle: string;
  candidateLogin: string;
  assessmentId: string;
};

/** The state an overdue check reads, with the clock passed in so it stays pure. */
export type AssessmentOverdueInput = {
  status: AssessmentStatus;
  dueAt: Date | null;
  now: Date;
};

// Everything the provisioning workflow needs, resolved once so no later step
// re-reads the same tables. All strings, so it crosses a step boundary intact.
/** What the provisioning workflow resolves before it touches GitHub. */
export type AssessmentProvisioningContext = {
  assessmentId: string;
  organizationId: string;
  /** The `github_app_installation` row id, for the repository record. */
  installationRowId: string;
  /** GitHub's numeric installation id, for minting a token. */
  installationId: string;
  accountLogin: string;
  accountType: GithubAccountType;
  candidateLogin: string;
  /** The deterministic bare repository name, without the owner. */
  repositoryName: string;
  templateRepositoryFullName: string | null;
  briefTitle: string;
  briefBody: string;
};

/** What creating the assessment repository returns to the steps that follow. */
export type AssessmentRepositoryProvisionResult = {
  githubRepoId: string;
  fullName: string;
  htmlUrl: string;
  defaultBranch: string;
  baselineSha: string | null;
  /** True when the repository was generated from a template, so it needs no README. */
  wasTemplated: boolean;
};
