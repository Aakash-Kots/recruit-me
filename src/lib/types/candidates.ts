import type { CallKind } from "@/lib/enums/calls";
import type {
  CandidateLeadScope,
  CandidatesFilterKey,
} from "@/lib/enums/candidates";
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
  AssessmentHumanReviewBoard,
  AssessmentSummary,
} from "@/lib/types/assessments";
import type { ParsedFilterQuery } from "@/lib/types/filter-query";
import type { LeadCandidateSummary } from "@/lib/types/leads";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One of a tracked candidate's leads, placed within its role's stage order. */
export type WorkspaceCandidateLead = {
  leadId: string;
  roleId: string;
  roleName: string;
  stageName: string;
  /** The stage's 1-based ordinal in its role, not the gapped `position` column. */
  stageIndex: number;
  stageCount: number;
  status: LeadStatus;
  updatedAt: Date;
};

/** The next booked call with a tracked candidate. */
export type WorkspaceCandidateCall = {
  callId: string;
  leadId: string;
  kind: CallKind;
  scheduledAt: Date;
};

/** One person a workspace is tracking, with every lead it holds on them. */
export type WorkspaceCandidate = {
  candidate: LeadCandidateSummary;
  /** Most recently updated first. */
  leads: WorkspaceCandidateLead[];
  latestAssessment: AssessmentSummary | null;
  nextCall: WorkspaceCandidateCall | null;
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
  stage: string | undefined;
  query: string | undefined;
};

/** Input to narrow tracked candidates to a scope and a parsed filter query. */
export type FilterWorkspaceCandidatesInput = {
  candidates: WorkspaceCandidate[];
  scope: CandidateLeadScope;
  filter: ParsedFilterQuery<CandidatesFilterKey>;
};

/** Input to list the role and stage names the tracked list's filter menus offer. */
export type ListCandidateFilterOptionsInput = {
  candidates: WorkspaceCandidate[];
  scope: CandidateLeadScope;
  /** Role tokens already ticked; stages are narrowed to those roles when any are. */
  selectedRoleTokens: string[];
};

/** The role and stage names the tracked list's filter menus offer, sorted by name. */
export type CandidateFilterOptions = {
  roleNames: string[];
  stageNames: string[];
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
  daysInStage: number;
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
  nextCall: WorkspaceCandidateCall | null;
  evidence: CandidateEvidence;
  resume: CandidatePersonResume | null;
};

/** One lead an assessment can be issued against, named by its role. */
export type IssueAssessmentLeadOption = {
  leadId: string;
  roleName: string;
};

/** Input to pick which of a candidate's assessments their page shows. */
export type PickSelectedAssessmentInput = {
  assessments: AssessmentSummary[];
  /** The `?assessment=` param, which may name one that is not theirs. */
  requestedAssessmentId: string | undefined;
};

/** What `describeCandidateNextStep` reads: the headline assessment, the next call, and now. */
export type DescribeCandidateNextStepInput = {
  assessment: AssessmentSummary | null;
  nextCall: WorkspaceCandidateCall | null;
  now: Date;
};

/** The one thing to know next about a candidate, as their page header shows it. */
export type CandidateNextStep = {
  tone: StatusTone;
  label: string;
};

// Built once per assessment id, so the headline and focused assessments share
// their reads when they are the same one.
/** One assessment on a candidate's page with its dashboard and, once reviewable, its review board. */
export type CandidateAssessmentReads = {
  assessment: AssessmentSummary;
  dashboard: Promise<AssessmentDashboard>;
  /** Null before submission, when there is nothing to review. */
  review: Promise<AssessmentHumanReviewBoard> | null;
};
