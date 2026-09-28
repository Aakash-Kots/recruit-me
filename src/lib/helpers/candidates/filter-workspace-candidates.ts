import { CandidatesFilterKey } from "@/lib/enums/candidates";
import { isRoleCandidateInScope } from "@/lib/helpers/candidates/is-role-candidate-in-scope";
import { toFilterToken } from "@/lib/helpers/common/to-filter-token";
import type {
  FilterWorkspaceCandidatesInput,
  WorkspaceCandidate,
} from "@/lib/types/candidates";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Role and decision narrow a candidate's role candidate lines rather than the candidate,
// so a row only shows the role candidates that matched; one left with none drops out.
/** Tracked candidates a scope and parsed filter query match; values OR within a key, keys AND. */
export function filterWorkspaceCandidates({
  candidates,
  scope,
  filter,
}: FilterWorkspaceCandidatesInput): WorkspaceCandidate[] {
  const roleTokens = (filter.qualifiers[CandidatesFilterKey.Role] ?? []).map(toFilterToken);
  const statusTokens = (filter.qualifiers[CandidatesFilterKey.Status] ?? []).map(toFilterToken);
  const words = filter.text
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word.length > 0);

  return candidates.flatMap((entry) => {
    const { candidate } = entry;
    const searchableText =
      `${candidate.name} ${candidate.headline ?? ""} ${candidate.location ?? ""}`.toLowerCase();
    if (!words.every((word) => searchableText.includes(word))) return [];

    const roleCandidates = entry.roleCandidates.filter(
      (roleCandidate) =>
        isRoleCandidateInScope(roleCandidate.status, scope) &&
        (roleTokens.length === 0 || roleTokens.includes(toFilterToken(roleCandidate.roleName))) &&
        (statusTokens.length === 0 || statusTokens.includes(toFilterToken(roleCandidate.status))),
    );
    return roleCandidates.length === 0 ? [] : [{ ...entry, roleCandidates }];
  });
}
