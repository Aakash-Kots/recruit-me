import type {
  RoleCandidatesTab,
  RoleLeadFilterKey,
  RoleLeadSort,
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

// A detached brief keeps a column while the role still has assessments of it,
// so detaching never hides someone's work.
/** One brief a role's page shows a column for. */
export type RoleBriefColumn = {
  brief: AssessmentBriefSummary;
  /** False for a brief detached from the role that still has assessments on it. */
  isAttached: boolean;
};

/** A role page as one payload, so it renders from a single read. */
export type RoleCandidates = {
  role: RoleSummary;
  /** Attached briefs in the role's order, then detached ones with assessments. */
  briefs: RoleBriefColumn[];
  /** Every candidate whatever the decision, most recently added first. */
  candidates: RoleCandidate[];
};

/** One attached brief as a role lists it, in the role's order. */
export type RoleBriefRow = {
  roleId: string;
  brief: AssessmentBriefSummary;
};

/** A role by id and name, for a list that names the roles something is on. */
export type RoleName = {
  roleId: string;
  name: string;
};

/** The briefs one role gives out, in the role's order. */
export type RoleBriefs = {
  roleId: string;
  briefs: AssessmentBriefSummary[];
};

/** One role as its settings page edits it. */
export type RoleSettings = {
  role: RoleSummary;
  /** Attached briefs, in the role's order. */
  briefs: AssessmentBriefSummary[];
  /** Non-archived briefs of the workspace not yet on the role, newest first. */
  availableBriefs: AssessmentBriefSummary[];
};

/** One candidate × brief cell of a role's grid. */
export type RoleGridCell = {
  briefId: string;
  /** The latest assessment of this brief issued to the candidate, or null for none. */
  assessment: AssessmentSummary | null;
  /** The latest assessment's visible evals once collected; empty before that. */
  evals: EvalCellSummary[];
};

/** One row of a role's grid: the candidate plus one cell per brief column. */
export type RoleGridCandidate = RoleCandidate & {
  /** Aligned to the grid's brief columns. */
  cells: RoleGridCell[];
};

/** A role's grid page as one payload. */
export type RoleGrid = {
  role: RoleSummary;
  briefs: RoleBriefColumn[];
  candidates: RoleGridCandidate[];
};

/** How far a role's candidates have got with one of its briefs. */
export type RoleBriefProgress = {
  /** Candidates sent this brief at least once. */
  sentCount: number;
  /** Latest assessment still waiting on the candidate: invited through in progress. */
  openCount: number;
  /** Latest assessment handed in, whether or not it has been completed since. */
  submittedCount: number;
};

/** A role's candidates and the brief to count their progress on. */
export type CountRoleBriefProgressInput = {
  candidates: RoleGridCandidate[];
  briefId: string;
};

/** A role's attached briefs plus the briefs its assessments were issued from. */
export type BuildRoleBriefColumnsInput = {
  /** In the role's order. */
  attached: AssessmentBriefSummary[];
  /** Every brief the role's assessments were issued from, whether attached or not. */
  issued: AssessmentBriefSummary[];
  assessments: AssessmentSummary[];
};

/** A role's columns and candidates, plus each collected assessment's eval cells. */
export type BuildRoleGridRowsInput = {
  briefs: RoleBriefColumn[];
  candidates: RoleCandidate[];
  evalsByAssessmentId: Map<string, EvalCellSummary[]>;
};

/** One role_brief row a role has now. */
export type CurrentRoleBrief = {
  id: string;
  briefId: string;
  position: number;
};

/** A role's current rows and the brief ids it should hold, in order. */
export type DiffRoleBriefsInput = {
  current: CurrentRoleBrief[];
  nextBriefIds: string[];
};

/** A brief id at its new position. */
export type PositionedRoleBrief = {
  briefId: string;
  position: number;
};

/** A kept role_brief row, by row id, at its new position. */
export type RepositionedRoleBrief = {
  id: string;
  position: number;
};

/** The writes that turn a role's current briefs into the next list. */
export type RoleBriefsDiff = {
  inserts: PositionedRoleBrief[];
  /** Row ids to delete. */
  deletes: string[];
  updates: RepositionedRoleBrief[];
};

/** One open role the search page can send an assessment for, with its active briefs. */
export type SendAssessmentRoleOption = {
  id: string;
  name: string;
  /** Active briefs only, in the role's order. */
  briefs: AssessmentBriefSummary[];
};

// One object rather than several props, because it is drilled from the search
// shell down through the buffer and the card to the control that uses it.
/** Everything the search control needs to send someone an assessment. */
export type SendAssessmentContext = {
  organizationId: string;
  orgSlug: string;
  /** False hides the control, since only a manager can send. */
  canSend: boolean;
  /** Open roles with at least one active brief. */
  roles: SendAssessmentRoleOption[];
};

/** The decision tab, filter box query, sort and selected brief a role page holds in its URL. */
export type RoleLeadsUrlState = {
  tab: RoleCandidatesTab;
  query: string;
  sort: RoleLeadSort;
  /** The brief whose candidates are shown; null means the role's first. */
  briefId: string | null;
};

/** Raw search param values for a role page, before defaults are applied. */
export type RoleLeadsRawSearchParams = {
  status: string | undefined;
  lang: string | undefined;
  query: string | undefined;
  sort: string | undefined;
  brief: string | undefined;
};

/** Input to narrow and order a role's candidates for the page. */
export type FilterRoleCandidatesInput<T extends RoleCandidate> = {
  candidates: T[];
  filter: ParsedFilterQuery<RoleLeadFilterKey>;
  sort: RoleLeadSort;
};
