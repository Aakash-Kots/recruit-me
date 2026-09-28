import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import type { WorkspaceCandidateRole } from "@/lib/types/candidates";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Role candidates arrive most recently updated first, so the first match is the latest.
/** The most recently updated active role candidate, else the most recent role candidate, else null. */
export function pickHeadlineRoleCandidate<RoleCandidate extends WorkspaceCandidateRole>(
  roleCandidates: readonly RoleCandidate[],
): RoleCandidate | null {
  return roleCandidates.find((roleCandidate) => roleCandidate.status === RoleCandidateStatus.Active) ?? roleCandidates[0] ?? null;
}
