import type { CallKind } from "@/lib/enums/calls";
import type {
  CandidateLeadScope,
  CandidatesFilterKey,
} from "@/lib/enums/candidates";
import type { LeadStatus } from "@/lib/enums/leads";
import type { AssessmentSummary } from "@/lib/types/assessments";
import type { ParsedFilterQuery } from "@/lib/types/filter-query";
import type { LeadCandidateSummary } from "@/lib/types/leads";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One of a tracked candidate's leads, placed within its pipeline's stage order. */
export type WorkspaceCandidateLead = {
  leadId: string;
  pipelineId: string;
  pipelineName: string;
  stageName: string;
  /** The stage's 1-based ordinal in its pipeline, not the gapped `position` column. */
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
  pipeline: string | undefined;
  stage: string | undefined;
  query: string | undefined;
};

/** Input to narrow tracked candidates to a scope and a parsed filter query. */
export type FilterWorkspaceCandidatesInput = {
  candidates: WorkspaceCandidate[];
  scope: CandidateLeadScope;
  filter: ParsedFilterQuery<CandidatesFilterKey>;
};

/** Input to list the pipeline and stage names the tracked list's filter menus offer. */
export type ListCandidateFilterOptionsInput = {
  candidates: WorkspaceCandidate[];
  scope: CandidateLeadScope;
  /** Pipeline tokens already ticked; stages are narrowed to those pipelines when any are. */
  selectedPipelineTokens: string[];
};

/** The pipeline and stage names the tracked list's filter menus offer, sorted by name. */
export type CandidateFilterOptions = {
  pipelineNames: string[];
  stageNames: string[];
};
