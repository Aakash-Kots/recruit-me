import { LeadStatus } from "@/lib/enums/leads";
import type {
  WorkspaceCandidate,
  WorkspaceCandidateLead,
} from "@/lib/types/candidates";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildLeadInput = {
  leadId: string;
  pipelineName: string;
  stageName: string;
  status?: LeadStatus;
};

type BuildWorkspaceCandidateInput = {
  id: string;
  name: string;
  headline?: string | null;
  location?: string | null;
  leads: WorkspaceCandidateLead[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A tracked candidate's lead with test defaults. */
export function buildLead({
  leadId,
  pipelineName,
  stageName,
  status = LeadStatus.Active,
}: BuildLeadInput): WorkspaceCandidateLead {
  return {
    leadId,
    pipelineId: `pl-${pipelineName}`,
    pipelineName,
    stageName,
    stageIndex: 1,
    stageCount: 3,
    status,
    updatedAt: new Date("2026-09-01T00:00:00Z"),
  };
}

/** A tracked candidate with test defaults. */
export function buildWorkspaceCandidate({
  id,
  name,
  headline = null,
  location = null,
  leads,
}: BuildWorkspaceCandidateInput): WorkspaceCandidate {
  return {
    candidate: {
      candidateProfileId: id,
      userId: `user-${id}`,
      name,
      image: null,
      headline,
      location,
      yearsExperience: null,
      isSearchable: true,
    },
    leads,
    latestAssessment: null,
    nextCall: null,
  };
}
