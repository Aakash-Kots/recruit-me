import { CandidatesFilterKey } from "@/lib/enums/candidates";
import { isLeadInScope } from "@/lib/helpers/candidates/is-lead-in-scope";
import { toFilterToken } from "@/lib/helpers/common/to-filter-token";
import type {
  FilterWorkspaceCandidatesInput,
  WorkspaceCandidate,
} from "@/lib/types/candidates";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Pipeline and stage narrow a candidate's lead lines rather than the candidate,
// so a row only shows the leads that matched; one left with none drops out.
/** Tracked candidates a scope and parsed filter query match; values OR within a key, keys AND. */
export function filterWorkspaceCandidates({
  candidates,
  scope,
  filter,
}: FilterWorkspaceCandidatesInput): WorkspaceCandidate[] {
  const pipelineTokens = (filter.qualifiers[CandidatesFilterKey.Pipeline] ?? []).map(toFilterToken);
  const stageTokens = (filter.qualifiers[CandidatesFilterKey.Stage] ?? []).map(toFilterToken);
  const words = filter.text
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word.length > 0);

  return candidates.flatMap((entry) => {
    const { candidate } = entry;
    const searchableText =
      `${candidate.name} ${candidate.headline ?? ""} ${candidate.location ?? ""}`.toLowerCase();
    if (!words.every((word) => searchableText.includes(word))) return [];

    const leads = entry.leads.filter(
      (lead) =>
        isLeadInScope(lead.status, scope) &&
        (pipelineTokens.length === 0 || pipelineTokens.includes(toFilterToken(lead.pipelineName))) &&
        (stageTokens.length === 0 || stageTokens.includes(toFilterToken(lead.stageName))),
    );
    return leads.length === 0 ? [] : [{ ...entry, leads }];
  });
}
