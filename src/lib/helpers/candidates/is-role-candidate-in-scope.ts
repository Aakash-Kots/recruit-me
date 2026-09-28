import { CandidateRoleScope } from "@/lib/enums/candidates";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Whether a role candidate with this status belongs in the tracked list under this scope. */
export function isRoleCandidateInScope(
  status: RoleCandidateStatus,
  scope: CandidateRoleScope,
): boolean {
  return scope === CandidateRoleScope.All || status === RoleCandidateStatus.Active;
}
