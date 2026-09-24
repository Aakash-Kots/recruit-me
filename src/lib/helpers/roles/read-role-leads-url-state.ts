import { ROLE_LEAD_FILTER_KEYS } from "@/lib/constants/roles";
import {
  RoleLeadFilterKey,
  RoleLeadSort,
  RoleLeadsView,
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

// An unknown view or sort falls back to the default rather than erroring, so an
// old or hand-edited link still opens the page.
/** A role page's view, filter box query and sort, read from its raw search params. */
export function readRoleLeadsUrlState({
  view,
  stage,
  lang,
  query,
  sort,
}: RoleLeadsRawSearchParams): RoleLeadsUrlState {
  const rawQuery = [
    stage === undefined ? "" : `${RoleLeadFilterKey.Stage}=${stage}`,
    lang === undefined ? "" : `${RoleLeadFilterKey.Lang}=${lang}`,
    query ?? "",
  ].join(" ");

  return {
    view:
      Object.values(RoleLeadsView).find((entry) => entry === view) ??
      RoleLeadsView.List,
    query: formatFilterQuery({
      parsed: parseFilterQuery({
        query: rawQuery,
        qualifierKeys: ROLE_LEAD_FILTER_KEYS,
      }),
      qualifierKeys: ROLE_LEAD_FILTER_KEYS,
    }),
    sort:
      Object.values(RoleLeadSort).find((entry) => entry === sort) ??
      RoleLeadSort.DaysInStage,
  };
}
