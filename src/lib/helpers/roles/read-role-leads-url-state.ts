import { ROLE_LEAD_FILTER_KEYS } from "@/lib/constants/roles";
import {
  RoleCandidatesTab,
  RoleLeadFilterKey,
  RoleLeadSort,
} from "@/lib/enums/roles";
import { formatFilterQuery } from "@/lib/helpers/common/format-filter-query";
import { parseFilterQuery } from "@/lib/helpers/common/parse-filter-query";
import type {
  RoleLeadsRawSearchParams,
  RoleLeadsUrlState,
} from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// An unknown tab or sort falls back to the default rather than erroring, so an
// old or hand-edited link still opens the page. The brief id is checked against
// the role's briefs by the page, which knows them.
/** A role page's decision tab, filter box query, sort and brief, read from its raw search params. */
export function readRoleLeadsUrlState({
  status,
  lang,
  query,
  sort,
  brief,
}: RoleLeadsRawSearchParams): RoleLeadsUrlState {
  const rawQuery = [
    lang === undefined ? "" : `${RoleLeadFilterKey.Lang}=${lang}`,
    query ?? "",
  ].join(" ");

  return {
    tab:
      Object.values(RoleCandidatesTab).find((entry) => entry === status) ??
      RoleCandidatesTab.Active,
    query: formatFilterQuery({
      parsed: parseFilterQuery({
        query: rawQuery,
        qualifierKeys: ROLE_LEAD_FILTER_KEYS,
      }),
      qualifierKeys: ROLE_LEAD_FILTER_KEYS,
    }),
    sort:
      Object.values(RoleLeadSort).find((entry) => entry === sort) ??
      RoleLeadSort.Added,
    briefId: brief === undefined || brief === "" ? null : brief,
  };
}
