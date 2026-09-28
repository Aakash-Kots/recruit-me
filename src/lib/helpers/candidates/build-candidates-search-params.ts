import { CANDIDATES_FILTER_KEYS } from "@/lib/constants/candidates";
import {
  CandidateRoleScope,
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
  const roleValues = parsed.qualifiers[CandidatesFilterKey.Role] ?? [];
  const statusValues = parsed.qualifiers[CandidatesFilterKey.Status] ?? [];

  const params = new URLSearchParams();
  if (scope !== CandidateRoleScope.Active) {
    params.set(CandidatesSearchParam.Scope, scope);
  }
  if (roleValues.length > 0) {
    params.set(CandidatesSearchParam.Role, roleValues.join(","));
  }
  if (statusValues.length > 0) {
    params.set(CandidatesSearchParam.Status, statusValues.join(","));
  }
  if (parsed.text.length > 0) {
    params.set(CandidatesSearchParam.Query, parsed.text);
  }
  return params.toString();
}
