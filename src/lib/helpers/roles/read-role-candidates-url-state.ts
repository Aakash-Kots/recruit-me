import { ROLE_CANDIDATE_FILTER_KEYS } from "@/lib/constants/roles";
import { RoleCandidateFilterKey } from "@/lib/enums/roles";
import { formatFilterQuery } from "@/lib/helpers/common/format-filter-query";
import { parseFilterQuery } from "@/lib/helpers/common/parse-filter-query";
import type {
  RoleCandidatesRawSearchParams,
  RoleCandidatesUrlState,
} from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The id is checked against the role's assessments by the page, which knows them.
/** A role page's filter box query and assessment, read from its raw search params. */
export function readRoleCandidatesUrlState({
  lang,
  query,
  assessment,
}: RoleCandidatesRawSearchParams): RoleCandidatesUrlState {
  const rawQuery = [
    lang === undefined ? "" : `${RoleCandidateFilterKey.Lang}=${lang}`,
    query ?? "",
  ].join(" ");

  return {
    query: formatFilterQuery({
      parsed: parseFilterQuery({
        query: rawQuery,
        qualifierKeys: ROLE_CANDIDATE_FILTER_KEYS,
      }),
      qualifierKeys: ROLE_CANDIDATE_FILTER_KEYS,
    }),
    roleAssessmentId:
      assessment === undefined || assessment === "" ? null : assessment,
  };
}
