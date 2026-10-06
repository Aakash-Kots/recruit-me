import type { RoleAssessmentStatus } from "@/lib/enums/assessments";
import type {
  RoleCandidateFilterKey,
  RoleCategory,
  RoleStatus,
} from "@/lib/enums/roles";
import type { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import type { EvalCellSummary } from "@/lib/types/assessment-evals";
import type { AssessmentSummary } from "@/lib/types/assessments";
import type { ParsedFilterQuery } from "@/lib/types/filter-query";
import type {
  CodeTaskReference,
  RoleAssessmentSettings,
  RoleAssessmentSuccessCriterion,
  SimulationExercise,
} from "@/lib/schemas";
import type { RoleCandidatePerson } from "@/lib/types/role-candidates";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The words in a role name that mark it as one category. */
export type RoleCategoryKeywords = {
  category: RoleCategory;
  keywords: readonly string[];
};

/** One role as the list page renders it. */
export type RoleSummary = {
  id: string;
  name: string;
  description: string | null;
  status: RoleStatus;
  category: RoleCategory;
  /** Active role candidates only, because a decided one is no longer being assessed. */
  activeCandidateCount: number;
  createdAt: Date;
};

/** One candidate a role holds, with the decision and every assessment issued to them. */
export type RoleCandidate = {
  roleCandidateId: string;
  candidate: RoleCandidatePerson;
  /** Most common first, from the candidate's commit activity. */
  languages: string[];
  status: RoleCandidateStatus;
  /** Newest first. */
  assessments: AssessmentSummary[];
  createdAt: Date;
  updatedAt: Date;
};

// An archived one was removed from the role while it had attempts; it keeps its
// column and its attempts but takes no new sends.
/** One assessment a role hosts: what candidates build plus how this role gives it out. */
export type RoleAssessmentSummary = {
  id: string;
  roleId: string;
  title: string;
  status: RoleAssessmentStatus;
  stackTags: string[];
  templateRepositoryFullName: string | null;
  version: number;
  /** Null until first issued; content edits after that bump the version. */
  firstIssuedAt: Date | null;
  settings: RoleAssessmentSettings;
  /** A simulation's scenario; null exactly when the kind is code. */
  exercises: SimulationExercise[] | null;
  /** The fingerprint of the scenario the last Test call heard; null before any. */
  exercisesLastTestedHash: string | null;
  /** What a good submission delivers, in authored order; always empty for a simulation. */
  successCriteria: RoleAssessmentSuccessCriterion[];
  /** The grader-only facts a code task type needs; never shown to a candidate. */
  codeTaskReference: CodeTaskReference | null;
  /** Why it can't be made active yet, or null when it holds everything publishing needs. */
  publishBlocker: string | null;
  updatedAt: Date;
};

/** Everything the role assessment editor and the candidate preview read. */
export type RoleAssessmentDetail = {
  roleAssessment: RoleAssessmentSummary;
  roleName: string;
  body: string;
};

/** A saved role assessment and the body it now holds. */
export type SavedRoleAssessmentContent = {
  roleAssessment: RoleAssessmentSummary;
  body: string;
};

/** A role page as one payload, so it renders from a single read. */
export type RoleCandidates = {
  role: RoleSummary;
  /** Active assessments in the role's order, then archived ones that have attempts. */
  roleAssessments: RoleAssessmentSummary[];
  /** Every candidate whatever the decision, most recently added first. */
  candidates: RoleCandidate[];
};

/** The assessments one role gives out, in the role's order. */
export type RoleAssessments = {
  roleId: string;
  roleAssessments: RoleAssessmentSummary[];
};

/** One role as its settings page edits it. */
export type RoleSettings = {
  role: RoleSummary;
  /** Non-archived assessments, in the role's order. */
  roleAssessments: RoleAssessmentSummary[];
};

/** Whether removing a role assessment archived it, because it had attempts, or deleted it. */
export type RemovedRoleAssessment = {
  isArchived: boolean;
};

/** One candidate × role assessment cell of a role's grid. */
export type RoleGridCell = {
  roleAssessmentId: string;
  /** The latest attempt at this role assessment, or null for none. */
  assessment: AssessmentSummary | null;
  /** The latest assessment's visible evals once collected; empty before that. */
  evals: EvalCellSummary[];
};

/** One row of a role's grid: the candidate plus one cell per role assessment. */
export type RoleGridCandidate = RoleCandidate & {
  /** Aligned to the grid's role assessments. */
  cells: RoleGridCell[];
};

/** A role's grid page as one payload. */
export type RoleGrid = {
  role: RoleSummary;
  roleAssessments: RoleAssessmentSummary[];
  candidates: RoleGridCandidate[];
};

/** How far a role's candidates have got with one of its assessments. */
export type RoleAssessmentProgress = {
  /** Candidates sent this assessment at least once. */
  sentCount: number;
  /** Latest assessment still waiting on the candidate: invited through in progress. */
  openCount: number;
  /** Latest assessment handed in, whether or not it has been completed since. */
  submittedCount: number;
};

/** A role's candidates and the role assessment to count their progress on. */
export type CountRoleAssessmentProgressInput = {
  candidates: RoleGridCandidate[];
  roleAssessmentId: string;
};

/** A role's candidates and the role assessment to split them on. */
export type SplitRoleCandidatesBySentInput = {
  candidates: RoleGridCandidate[];
  roleAssessmentId: string;
};

/** A role's candidates split by whether they have been sent one role assessment. */
export type RoleCandidatesBySent = {
  /** Sent it at least once, whatever became of the latest attempt. */
  sent: RoleGridCandidate[];
  notSent: RoleGridCandidate[];
};

/** A role's columns and candidates, plus each collected attempt's eval cells. */
export type BuildRoleGridRowsInput = {
  roleAssessments: RoleAssessmentSummary[];
  candidates: RoleCandidate[];
  evalsByAssessmentId: Map<string, EvalCellSummary[]>;
};

/** One active role_assessment row, by id, at its position. */
export type PositionedRoleAssessment = {
  id: string;
  position: number;
};

/** A role's active rows and the ids it should keep, in order. */
export type DiffRoleAssessmentOrderInput = {
  current: PositionedRoleAssessment[];
  nextIds: string[];
};

/** The writes that turn a role's active assessments into the next order. */
export type RoleAssessmentOrderDiff = {
  /** Row ids to take off the role, archiving any with attempts. */
  removes: string[];
  updates: PositionedRoleAssessment[];
};

/** One open role the search page can send an assessment for, with its sendable assessments. */
export type SendAssessmentRoleOption = {
  id: string;
  name: string;
  /** Those that are active, in the role's order. */
  roleAssessments: RoleAssessmentSummary[];
};

// One object rather than several props, because it is drilled from the search
// shell down through the buffer and the card to the control that uses it.
/** Everything the search control needs to send someone an assessment. */
export type SendAssessmentContext = {
  organizationId: string;
  orgSlug: string;
  /** False hides the control, since only a manager can send. */
  canSend: boolean;
  /** Open roles with at least one sendable assessment. */
  roles: SendAssessmentRoleOption[];
};

/** The filter box query and selected assessment a role page holds in its URL. */
export type RoleCandidatesUrlState = {
  query: string;
};

/** Raw search param values for a role page, before defaults are applied. */
export type RoleCandidatesRawSearchParams = {
  lang: string | undefined;
  query: string | undefined;
};

/** Input to narrow and order a role's candidates for the page. */
export type FilterRoleCandidatesInput<T extends RoleCandidate> = {
  candidates: T[];
  filter: ParsedFilterQuery<RoleCandidateFilterKey>;
};
