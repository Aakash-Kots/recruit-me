import { ROLE_LEAD_FILTER_KEYS } from "@/lib/constants/roles";
import {
  RoleLeadFilterKey,
  RoleLeadSort,
  RoleLeadsSearchParam,
  RoleLeadsView,
} from "@/lib/enums/roles";
import { parseFilterQuery } from "@/lib/helpers/common/parse-filter-query";
import type { RoleLeadsUrlState } from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Defaults are left out, so the plain role URL stays the canonical link to
// the List view with nothing filtered.
/** The search string holding a role page's view, filters and sort, without a leading `?`. */
export function buildRoleLeadsSearchParams({
  view,
  query,
  sort,
}: RoleLeadsUrlState): string {
  const parsed = parseFilterQuery({
    query,
    qualifierKeys: ROLE_LEAD_FILTER_KEYS,
  });
  const stageValues = parsed.qualifiers[RoleLeadFilterKey.Stage] ?? [];
  const languageValues = parsed.qualifiers[RoleLeadFilterKey.Lang] ?? [];

  const params = new URLSearchParams();
  if (view !== RoleLeadsView.List) {
    params.set(RoleLeadsSearchParam.View, view);
  }
  if (stageValues.length > 0) {
    params.set(RoleLeadsSearchParam.Stage, stageValues.join(","));
  }
  if (languageValues.length > 0) {
    params.set(RoleLeadsSearchParam.Lang, languageValues.join(","));
  }
  if (parsed.text.length > 0) {
    params.set(RoleLeadsSearchParam.Query, parsed.text);
  }
  if (sort !== RoleLeadSort.DaysInStage) {
    params.set(RoleLeadsSearchParam.Sort, sort);
  }
  return params.toString();
}
