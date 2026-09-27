import { ROLE_LEAD_FILTER_KEYS } from "@/lib/constants/roles";
import {
  RoleCandidatesTab,
  RoleLeadFilterKey,
  RoleLeadSort,
  RoleLeadsSearchParam,
} from "@/lib/enums/roles";
import { parseFilterQuery } from "@/lib/helpers/common/parse-filter-query";
import type { RoleLeadsUrlState } from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Defaults are left out, so the plain role URL stays the canonical link to
// the active candidates with nothing filtered.
/** The search string holding a role page's decision tab, filters, sort and brief, without a leading `?`. */
export function buildRoleLeadsSearchParams({
  tab,
  query,
  sort,
  briefId,
}: RoleLeadsUrlState): string {
  const parsed = parseFilterQuery({
    query,
    qualifierKeys: ROLE_LEAD_FILTER_KEYS,
  });
  const languageValues = parsed.qualifiers[RoleLeadFilterKey.Lang] ?? [];

  const params = new URLSearchParams();
  if (tab !== RoleCandidatesTab.Active) {
    params.set(RoleLeadsSearchParam.Status, tab);
  }
  if (languageValues.length > 0) {
    params.set(RoleLeadsSearchParam.Lang, languageValues.join(","));
  }
  if (parsed.text.length > 0) {
    params.set(RoleLeadsSearchParam.Query, parsed.text);
  }
  if (sort !== RoleLeadSort.Added) {
    params.set(RoleLeadsSearchParam.Sort, sort);
  }
  if (briefId !== null) {
    params.set(RoleLeadsSearchParam.Brief, briefId);
  }
  return params.toString();
}
