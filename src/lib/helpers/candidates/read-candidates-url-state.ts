import { CANDIDATES_FILTER_KEYS } from "@/lib/constants/candidates";
import {
  CandidateLeadScope,
  CandidatesFilterKey,
} from "@/lib/enums/candidates";
import { formatFilterQuery } from "@/lib/helpers/common/format-filter-query";
import { parseFilterQuery } from "@/lib/helpers/common/parse-filter-query";
import type {
  CandidatesRawSearchParams,
  CandidatesUrlState,
} from "@/lib/types/candidates";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// An unknown scope falls back to Active rather than erroring, so an old or
// hand-edited link still opens the list.
/** The tracked candidates list's scope and filter box query, read from its raw search params. */
export function readCandidatesUrlState({
  scope,
  pipeline,
  stage,
  query,
}: CandidatesRawSearchParams): CandidatesUrlState {
  const rawQuery = [
    pipeline === undefined ? "" : `${CandidatesFilterKey.Pipeline}=${pipeline}`,
    stage === undefined ? "" : `${CandidatesFilterKey.Stage}=${stage}`,
    query ?? "",
  ].join(" ");

  return {
    scope:
      Object.values(CandidateLeadScope).find((entry) => entry === scope) ??
      CandidateLeadScope.Active,
    query: formatFilterQuery({
      parsed: parseFilterQuery({
        query: rawQuery,
        qualifierKeys: CANDIDATES_FILTER_KEYS,
      }),
      qualifierKeys: CANDIDATES_FILTER_KEYS,
    }),
  };
}
