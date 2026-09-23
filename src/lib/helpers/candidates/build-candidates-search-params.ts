import { CANDIDATES_FILTER_KEYS } from "@/lib/constants/candidates";
import {
  CandidateLeadScope,
  CandidatesFilterKey,
  CandidatesSearchParam,
} from "@/lib/enums/candidates";
import { parseFilterQuery } from "@/lib/helpers/common/parse-filter-query";
import type { CandidatesUrlState } from "@/lib/types/candidates";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Defaults are left out, so the plain Candidates URL stays the canonical link to
// the active list with nothing filtered.
/** The search string holding the tracked candidates list's scope and filters, without a leading `?`. */
export function buildCandidatesSearchParams({
  scope,
  query,
}: CandidatesUrlState): string {
  const parsed = parseFilterQuery({
    query,
    qualifierKeys: CANDIDATES_FILTER_KEYS,
  });
  const pipelineValues = parsed.qualifiers[CandidatesFilterKey.Pipeline] ?? [];
  const stageValues = parsed.qualifiers[CandidatesFilterKey.Stage] ?? [];

  const params = new URLSearchParams();
  if (scope !== CandidateLeadScope.Active) {
    params.set(CandidatesSearchParam.Scope, scope);
  }
  if (pipelineValues.length > 0) {
    params.set(CandidatesSearchParam.Pipeline, pipelineValues.join(","));
  }
  if (stageValues.length > 0) {
    params.set(CandidatesSearchParam.Stage, stageValues.join(","));
  }
  if (parsed.text.length > 0) {
    params.set(CandidatesSearchParam.Query, parsed.text);
  }
  return params.toString();
}
