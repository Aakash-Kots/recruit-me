import { LeadStatus } from "@/lib/enums/leads";
import { isLeadInScope } from "@/lib/helpers/candidates/is-lead-in-scope";
import { toFilterToken } from "@/lib/helpers/common/to-filter-token";
import type {
  CandidateFilterOptions,
  ListCandidateFilterOptionsInput,
} from "@/lib/types/candidates";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The role names and decisions the tracked list's filter menus offer for the leads in scope. */
export function listCandidateFilterOptions({
  candidates,
  scope,
  selectedRoleTokens,
}: ListCandidateFilterOptionsInput): CandidateFilterOptions {
  const scopedLeads = candidates
    .flatMap((entry) => entry.leads)
    .filter((lead) => isLeadInScope(lead.status, scope));
  const statusLeads =
    selectedRoleTokens.length === 0
      ? scopedLeads
      : scopedLeads.filter((lead) =>
          selectedRoleTokens.includes(toFilterToken(lead.roleName)),
        );

  return {
    roleNames: [...new Set(scopedLeads.map((lead) => lead.roleName))].sort(
      (left, right) => left.localeCompare(right),
    ),
    statuses: Object.values(LeadStatus).filter((status) =>
      statusLeads.some((lead) => lead.status === status),
    ),
  };
}
