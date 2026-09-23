import { isLeadInScope } from "@/lib/helpers/candidates/is-lead-in-scope";
import { toFilterToken } from "@/lib/helpers/common/to-filter-token";
import type {
  CandidateFilterOptions,
  ListCandidateFilterOptionsInput,
} from "@/lib/types/candidates";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Stages are narrowed to the ticked pipelines because stage names repeat across
// pipelines, and a flat list of every pipeline's stages reads as noise.
/** The pipeline and stage names the tracked list's filter menus offer for the leads in scope. */
export function listCandidateFilterOptions({
  candidates,
  scope,
  selectedPipelineTokens,
}: ListCandidateFilterOptionsInput): CandidateFilterOptions {
  const scopedLeads = candidates
    .flatMap((entry) => entry.leads)
    .filter((lead) => isLeadInScope(lead.status, scope));
  const stageLeads =
    selectedPipelineTokens.length === 0
      ? scopedLeads
      : scopedLeads.filter((lead) =>
          selectedPipelineTokens.includes(toFilterToken(lead.pipelineName)),
        );

  return {
    pipelineNames: [...new Set(scopedLeads.map((lead) => lead.pipelineName))].sort(
      (left, right) => left.localeCompare(right),
    ),
    stageNames: [...new Set(stageLeads.map((lead) => lead.stageName))].sort(
      (left, right) => left.localeCompare(right),
    ),
  };
}
