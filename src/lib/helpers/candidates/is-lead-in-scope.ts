import { CandidateLeadScope } from "@/lib/enums/candidates";
import { LeadStatus } from "@/lib/enums/leads";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Whether a lead with this status belongs in the tracked list under this scope. */
export function isLeadInScope(
  status: LeadStatus,
  scope: CandidateLeadScope,
): boolean {
  return scope === CandidateLeadScope.All || status === LeadStatus.Active;
}
