import { ROLE_LEAD_FILTER_KEYS } from "@/lib/constants/roles";
import { RoleLeadFilterKey } from "@/lib/enums/roles";
import { formatFilterQuery } from "@/lib/helpers/common/format-filter-query";
import { parseFilterQuery } from "@/lib/helpers/common/parse-filter-query";
import type {
  RoleLeadsRawSearchParams,
  RoleLeadsUrlState,
} from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The brief id is checked against the role's briefs by the page, which knows them.
/** A role page's filter box query and brief, read from its raw search params. */
export function readRoleLeadsUrlState({
  lang,
  query,
  brief,
}: RoleLeadsRawSearchParams): RoleLeadsUrlState {
  const rawQuery = [
    lang === undefined ? "" : `${RoleLeadFilterKey.Lang}=${lang}`,
    query ?? "",
  ].join(" ");

  return {
    query: formatFilterQuery({
      parsed: parseFilterQuery({
        query: rawQuery,
        qualifierKeys: ROLE_LEAD_FILTER_KEYS,
      }),
      qualifierKeys: ROLE_LEAD_FILTER_KEYS,
    }),
    briefId: brief === undefined || brief === "" ? null : brief,
  };
}
