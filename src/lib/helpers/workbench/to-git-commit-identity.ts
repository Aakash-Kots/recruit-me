import type { GitCommitIdentity } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToGitCommitIdentityInput = {
  login: string;
  githubUserDatabaseId: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The noreply address GitHub itself issues, so commits made in the sandbox are
// attributed to the candidate even though the App's token is what pushes them.
/** The git author a candidate's commits inside the workbench are made under. */
export function toGitCommitIdentity({
  login,
  githubUserDatabaseId,
}: ToGitCommitIdentityInput): GitCommitIdentity {
  return {
    name: login,
    email: `${githubUserDatabaseId}+${login}@users.noreply.github.com`,
  };
}
