import type {
  CandidateRoleScope,
  CandidatesFilterKey,
} from "@/lib/enums/candidates";
import type { AssessmentStatus } from "@/lib/enums/assessments";
import type { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import type { ResumeFileFormat } from "@/lib/enums/resume";
import type { StatusTone } from "@/lib/enums/status";
import type {
  SearchTerminalEvidence,
  SearchTerminalRepository,
  SearchTerminalVerdict,
} from "@/lib/schemas";
import type { AssessmentFollowUpSummary } from "@/lib/types/assessment-follow-ups";
import type {
  AssessmentDashboard,
  AssessmentSummary,
} from "@/lib/types/assessments";
import type { ParsedFilterQuery } from "@/lib/types/filter-query";
import type { RoleCandidatePerson } from "@/lib/types/role-candidates";
import type { RoleAssessmentSummary } from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One of a tracked candidate's role candidates, with where its assessments stand. */
export type WorkspaceCandidateRole = {
  roleCandidateId: string;
  roleId: string;
  roleName: string;
  status: RoleCandidateStatus;
  /** The role candidate's most recently updated assessment's status; null before one is issued. */
  latestAssessmentStatus: AssessmentStatus | null;
  updatedAt: Date;
};

/** One person a workspace is tracking, with every role candidate it holds on them. */
export type WorkspaceCandidate = {
  candidate: RoleCandidatePerson;
  /** Most recently updated first. */
  roleCandidates: WorkspaceCandidateRole[];
  latestAssessment: AssessmentSummary | null;
};

/** The tracked candidates list's scope and filter box query, as held in the URL. */
export type CandidatesUrlState = {
  scope: CandidateRoleScope;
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
  scope: CandidateRoleScope;
  filter: ParsedFilterQuery<CandidatesFilterKey>;
};

/** Input to list the role names and decisions the tracked list's filter menus offer. */
export type ListCandidateFilterOptionsInput = {
  candidates: WorkspaceCandidate[];
  scope: CandidateRoleScope;
  /** Role tokens already ticked; decisions are narrowed to those roles when any are. */
  selectedRoleTokens: string[];
};

/** The role names and decisions the tracked list's filter menus offer. */
export type CandidateFilterOptions = {
  /** Sorted by name. */
  roleNames: string[];
  /** In `RoleCandidateStatus` order. */
  statuses: RoleCandidateStatus[];
};

/** What search already concluded about one candidate, read back for a workspace page. */
export type CandidateEvidence = {
  verdicts: SearchTerminalVerdict[];
  repositories: SearchTerminalRepository[];
  citedEvidence: SearchTerminalEvidence[];
};

/** The newest note left on a role candidate, as a one-line preview. */
export type CandidatePersonRoleCandidateNote = {
  body: string;
  createdAt: Date;
};

/** One of a person's role candidates as their page's roles card lists it. */
export type CandidatePersonRoleCandidate = WorkspaceCandidateRole & {
  ownerName: string | null;
  noteCount: number;
  latestNote: CandidatePersonRoleCandidateNote | null;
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
  candidate: RoleCandidatePerson;
  githubLogin: string | null;
  /** Most recently updated first. */
  roleCandidates: CandidatePersonRoleCandidate[];
  /** Every assessment this workspace issued them, unfinished first, then most recently updated. */
  assessments: AssessmentSummary[];
  evidence: CandidateEvidence;
  resume: CandidatePersonResume | null;
};

/** One role candidate an assessment can be issued against, named by its role, with the assessments that role gives out. */
export type IssueAssessmentRoleCandidateOption = {
  roleCandidateId: string;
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
/** One assessment on a candidate's page with its dashboard and follow-up. */
export type CandidateAssessmentReads = {
  assessment: AssessmentSummary;
  dashboard: Promise<AssessmentDashboard>;
  /** Null when the submission opened no follow-up. */
  followUp: Promise<AssessmentFollowUpSummary | null>;
};
