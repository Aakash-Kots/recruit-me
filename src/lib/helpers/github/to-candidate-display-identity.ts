import type {
  CandidateDisplayIdentity,
  GithubPublicIdentityNode,
} from "@/lib/types/github";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// GitHub's `name` is free text the account holder never has to set, and it is
// null often enough that treating it as required would leave profiles unnamed.
/** Read a public account's display identity, falling back to its login. */
export function toCandidateDisplayIdentity(
  node: GithubPublicIdentityNode,
): CandidateDisplayIdentity {
  const trimmedName = node.name?.trim();

  return {
    displayName:
      trimmedName !== undefined && trimmedName.length > 0
        ? trimmedName
        : node.login,
    avatarUrl: node.avatarUrl.length > 0 ? node.avatarUrl : null,
  };
}
