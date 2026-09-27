import type {
  CandidateLeadScope,
  CandidatesFilterKey,
} from "@/lib/enums/candidates";
import type { AssessmentStatus } from "@/lib/enums/assessments";
import type { LeadStatus } from "@/lib/enums/leads";
import type { ResumeFileFormat } from "@/lib/enums/resume";
import type { StatusTone } from "@/lib/enums/status";
import type {
  SearchTerminalEvidence,
  SearchTerminalRepository,
  SearchTerminalVerdict,
} from "@/lib/schemas";
import type {
  AssessmentDashboard,
  AssessmentSummary,
} from "@/lib/types/assessments";
import type { ParsedFilterQuery } from "@/lib/types/filter-query";
import type { LeadCandidateSummary } from "@/lib/types/leads";
import type { RoleAssessmentSummary } from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One of a tracked candidate's leads, with where its assessments stand. */
export type WorkspaceCandidateLead = {
  leadId: string;
  roleId: string;
  roleName: string;
  status: LeadStatus;
  /** The lead's most recently updated assessment's status; null before one is issued. */
  latestAssessmentStatus: AssessmentStatus | null;
  updatedAt: Date;
};

/** One person a workspace is tracking, with every lead it holds on them. */
export type WorkspaceCandidate = {
  candidate: LeadCandidateSummary;
  /** Most recently updated first. */
  leads: WorkspaceCandidateLead[];
  latestAssessment: AssessmentSummary | null;
};

/** The tracked candidates list's scope and filter box query, as held in the URL. */
export type CandidatesUrlState = {
  scope: CandidateLeadScope;
  query: string;
};

/** Raw search param values for the tracked candidates list, before defaults are applied. */
export type CandidatesRawSearchParams = {
  scope: string | undefined;
  role: string | undefined;
  status: string | undefined;
  query: string | undefined;
};

/** Input to narrow tracked candidates to a scope and a parsed filter query. */
export type FilterWorkspaceCandidatesInput = {
  candidates: WorkspaceCandidate[];
  scope: CandidateLeadScope;
  filter: ParsedFilterQuery<CandidatesFilterKey>;
};

/** Input to list the role names and decisions the tracked list's filter menus offer. */
export type ListCandidateFilterOptionsInput = {
  candidates: WorkspaceCandidate[];
  scope: CandidateLeadScope;
  /** Role tokens already ticked; decisions are narrowed to those roles when any are. */
  selectedRoleTokens: string[];
};

/** The role names and decisions the tracked list's filter menus offer. */
export type CandidateFilterOptions = {
  /** Sorted by name. */
  roleNames: string[];
  /** In `LeadStatus` order. */
  statuses: LeadStatus[];
};

/** What search already concluded about one candidate, read back for a workspace page. */
export type CandidateEvidence = {
  verdicts: SearchTerminalVerdict[];
  repositories: SearchTerminalRepository[];
  citedEvidence: SearchTerminalEvidence[];
};

/** The newest note left on a lead, as a one-line preview. */
export type CandidatePersonLeadNote = {
  body: string;
  createdAt: Date;
};

/** One of a person's leads as their page's roles card lists it. */
export type CandidatePersonLead = WorkspaceCandidateLead & {
  ownerName: string | null;
  noteCount: number;
  latestNote: CandidatePersonLeadNote | null;
};

/** The candidate's active resume, described well enough to open it later. */
export type CandidatePersonResume = {
  format: ResumeFileFormat;
  /** Null when extraction did not count pages, which the viewer then does itself. */
  pageCount: number | null;
  filename: string;
};

/** Everything one tracked candidate's page reads. */
export type CandidatePersonDetail = {
  candidate: LeadCandidateSummary;
  githubLogin: string | null;
  /** Most recently updated first. */
  leads: CandidatePersonLead[];
  /** Every assessment this workspace issued them, unfinished first, then most recently updated. */
  assessments: AssessmentSummary[];
  evidence: CandidateEvidence;
  resume: CandidatePersonResume | null;
};

/** One lead an assessment can be issued against, named by its role, with the assessments that role gives out. */
export type IssueAssessmentLeadOption = {
  leadId: string;
  roleName: string;
  /** Those whose brief is active, in the role's order. */
  roleAssessments: RoleAssessmentSummary[];
};

/** Input to pick which of a candidate's assessments their page shows. */
export type PickSelectedAssessmentInput = {
  assessments: AssessmentSummary[];
  /** The `?assessment=` param, which may name one that is not theirs. */
  requestedAssessmentId: string | undefined;
};

/** What `describeCandidateNextStep` reads: the headline assessment and now. */
export type DescribeCandidateNextStepInput = {
  assessment: AssessmentSummary | null;
  now: Date;
};

/** The one thing to know next about a candidate, as their page header shows it. */
export type CandidateNextStep = {
  tone: StatusTone;
  label: string;
};

// Built once per assessment id, so the headline and focused assessments share
// their reads when they are the same one.
/** One assessment on a candidate's page with its dashboard. */
export type CandidateAssessmentReads = {
  assessment: AssessmentSummary;
  dashboard: Promise<AssessmentDashboard>;
};
