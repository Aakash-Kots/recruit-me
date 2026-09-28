import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { isRoleCandidateInScope } from "@/lib/helpers/candidates/is-role-candidate-in-scope";
import { toFilterToken } from "@/lib/helpers/common/to-filter-token";
import type {
  CandidateFilterOptions,
  ListCandidateFilterOptionsInput,
} from "@/lib/types/candidates";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The role names and decisions the tracked list's filter menus offer for the role candidates in scope. */
export function listCandidateFilterOptions({
  candidates,
  scope,
  selectedRoleTokens,
}: ListCandidateFilterOptionsInput): CandidateFilterOptions {
  const scopedRoleCandidates = candidates
    .flatMap((entry) => entry.roleCandidates)
    .filter((roleCandidate) => isRoleCandidateInScope(roleCandidate.status, scope));
  const statusRoleCandidates =
    selectedRoleTokens.length === 0
      ? scopedRoleCandidates
      : scopedRoleCandidates.filter((roleCandidate) =>
          selectedRoleTokens.includes(toFilterToken(roleCandidate.roleName)),
        );

  return {
    roleNames: [...new Set(scopedRoleCandidates.map((roleCandidate) => roleCandidate.roleName))].sort(
      (left, right) => left.localeCompare(right),
    ),
    statuses: Object.values(RoleCandidateStatus).filter((status) =>
      statusRoleCandidates.some((roleCandidate) => roleCandidate.status === status),
    ),
  };
}
