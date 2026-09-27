import type {
  RoleLeadFilterKey,
  RoleCategory,
  RoleStatus,
} from "@/lib/enums/roles";
import type { LeadStatus } from "@/lib/enums/leads";
import type { EvalCellSummary } from "@/lib/types/assessment-evals";
import type {
  AssessmentBriefSummary,
  AssessmentSummary,
} from "@/lib/types/assessments";
import type { ParsedFilterQuery } from "@/lib/types/filter-query";
import type { RoleAssessmentSettings } from "@/lib/schemas";
import type { LeadCandidateSummary } from "@/lib/types/leads";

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
  /** Active leads only, because a decided one is no longer being assessed. */
  activeLeadCount: number;
  createdAt: Date;
};

/** One candidate a role holds, with the decision and every assessment issued to them. */
export type RoleCandidate = {
  leadId: string;
  candidate: LeadCandidateSummary;
  /** Most common first, from the candidate's commit activity. */
  languages: string[];
  status: LeadStatus;
  /** Newest first. */
  assessments: AssessmentSummary[];
  createdAt: Date;
  updatedAt: Date;
};

// An archived one was removed from the role while it had attempts; it keeps its
// column and its attempts but takes no new sends.
/** One assessment a role hosts: a brief plus how this role gives it out. */
export type RoleAssessmentSummary = {
  id: string;
  roleId: string;
  brief: AssessmentBriefSummary;
  settings: RoleAssessmentSettings;
  /** Null while the role gives it out. */
  archivedAt: Date | null;
};

/** A role page as one payload, so it renders from a single read. */
export type RoleCandidates = {
  role: RoleSummary;
  /** Active assessments in the role's order, then archived ones that have attempts. */
  roleAssessments: RoleAssessmentSummary[];
  /** Every candidate whatever the decision, most recently added first. */
  candidates: RoleCandidate[];
};

/** A role by id and name, for a list that names the roles something is on. */
export type RoleName = {
  roleId: string;
  name: string;
};

/** One role giving out a brief, named, with how it gives the brief out. */
export type BriefRoleAssessment = {
  roleName: string;
  roleAssessment: RoleAssessmentSummary;
};

/** The assessments one role gives out, in the role's order. */
export type RoleAssessments = {
  roleId: string;
  roleAssessments: RoleAssessmentSummary[];
};

/** One role as its settings page edits it. */
export type RoleSettings = {
  role: RoleSummary;
  /** Active assessments, in the role's order. */
  roleAssessments: RoleAssessmentSummary[];
  /** Non-archived briefs of the workspace the role does not give out, newest first. */
  availableBriefs: AssessmentBriefSummary[];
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
  /** Those whose brief is active, in the role's order. */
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

/** The filter box query and selected brief a role page holds in its URL. */
export type RoleLeadsUrlState = {
  query: string;
  /** The brief whose candidates are shown; null shows the brief cards alone. */
  briefId: string | null;
};

/** Raw search param values for a role page, before defaults are applied. */
export type RoleLeadsRawSearchParams = {
  lang: string | undefined;
  query: string | undefined;
  brief: string | undefined;
};

/** Input to narrow and order a role's candidates for the page. */
export type FilterRoleCandidatesInput<T extends RoleCandidate> = {
  candidates: T[];
  filter: ParsedFilterQuery<RoleLeadFilterKey>;
};
