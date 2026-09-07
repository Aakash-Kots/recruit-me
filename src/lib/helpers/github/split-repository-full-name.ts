import type { RepositoryCoordinates } from "@/lib/types/github-app";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A stored full name is always `owner/repo`, but a repository name can itself
// contain no slash, so the split is on the first separator only.
/** Split an `owner/repo` full name into its owner and repository name. */
export function splitRepositoryFullName(
  fullName: string,
): RepositoryCoordinates {
  const separatorIndex = fullName.indexOf("/");
  if (separatorIndex <= 0 || separatorIndex === fullName.length - 1) {
    return { ownerLogin: fullName, repositoryName: fullName };
  }

  return {
    ownerLogin: fullName.slice(0, separatorIndex),
    repositoryName: fullName.slice(separatorIndex + 1),
  };
}
