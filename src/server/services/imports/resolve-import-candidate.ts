import { env } from "@/env";
import { GithubImportItemStatus } from "@/lib/enums/imports";
import { toCandidateDisplayIdentity } from "@/lib/helpers/github/to-candidate-display-identity";
import type { ResolvedImportCandidate } from "@/lib/types/imports";
import { db, type DbOrTransaction } from "@/server/db/client";
import { findGithubAccountByGithubUserDatabaseId } from "@/server/services/github/find-github-account-by-github-user-database-id";
import { readPublicGithubIdentity } from "@/server/services/github/read-public-github-identity";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveImportCandidateInput = {
  login: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Reads only. Everything that writes is left to the caller, which can then
// commit the profile and whatever references it in one transaction.
/** Ask GitHub who a login is and decide whether importing them is still needed. */
export async function resolveImportCandidate({
  login,
  database = db,
}: ResolveImportCandidateInput): Promise<ResolvedImportCandidate> {
  const identity = await readPublicGithubIdentity({
    login,
    accessToken: env.GITHUB_IMPORT_TOKEN,
  });

  if (identity === null) {
    return {
      isImportable: false,
      outcome: {
        status: GithubImportItemStatus.Failed,
        error: "no such GitHub account",
        isRetryable: false,
      },
    };
  }

  // Keyed on the numeric id, not the login: the same person under a renamed
  // login must read as a duplicate rather than importing twice.
  const existing = await findGithubAccountByGithubUserDatabaseId({
    githubUserDatabaseId: String(identity.databaseId),
    database,
  });

  if (existing !== null) {
    return {
      isImportable: false,
      outcome: {
        status: GithubImportItemStatus.Skipped,
        candidateProfileId: existing.candidateProfileId,
      },
    };
  }

  const display = toCandidateDisplayIdentity(identity);
  return {
    isImportable: true,
    login: identity.login,
    githubUserNodeId: identity.id,
    githubUserDatabaseId: String(identity.databaseId),
    displayName: display.displayName,
    avatarUrl: display.avatarUrl,
  };
}
