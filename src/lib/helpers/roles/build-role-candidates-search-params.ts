import { ROLE_CANDIDATE_FILTER_KEYS } from "@/lib/constants/roles";
import { RoleCandidateFilterKey, RoleCandidatesSearchParam } from "@/lib/enums/roles";
import { parseFilterQuery } from "@/lib/helpers/common/parse-filter-query";
import type { RoleCandidatesUrlState } from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Empty values are left out, so the plain role URL stays the canonical link to
// the assessment cards with nothing filtered.
/** The search string holding a role page's filters and assessment, without a leading `?`. */
export function buildRoleCandidatesSearchParams({
  query,
  roleAssessmentId,
}: RoleCandidatesUrlState): string {
  const parsed = parseFilterQuery({
    query,
    qualifierKeys: ROLE_CANDIDATE_FILTER_KEYS,
  });
  const languageValues = parsed.qualifiers[RoleCandidateFilterKey.Lang] ?? [];

  const params = new URLSearchParams();
  if (languageValues.length > 0) {
    params.set(RoleCandidatesSearchParam.Lang, languageValues.join(","));
  }
  if (parsed.text.length > 0) {
    params.set(RoleCandidatesSearchParam.Query, parsed.text);
  }
  if (roleAssessmentId !== null) {
    params.set(RoleCandidatesSearchParam.Assessment, roleAssessmentId);
  }
  return params.toString();
}
