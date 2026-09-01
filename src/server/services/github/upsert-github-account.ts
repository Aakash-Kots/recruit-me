import { GithubSyncStatus } from "@/lib/enums/github";
import { GithubPersistenceError } from "@/lib/errors/github";
import { db, type DbOrTransaction } from "@/server/db/client";
import { githubAccount } from "@/server/db/schema";
import type { GithubAccount } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UpsertGithubAccountInput = {
  candidateProfileId: string;
  githubUserNodeId: string;
  githubUserDatabaseId: string;
  login: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Record the candidate's GitHub identity and mark a sync as underway. */
export async function upsertGithubAccount(
  input: UpsertGithubAccountInput,
): Promise<GithubAccount> {
  const database = input.database ?? db;
  const identity = {
    githubUserNodeId: input.githubUserNodeId,
    githubUserDatabaseId: input.githubUserDatabaseId,
    login: input.login,
    syncStatus: GithubSyncStatus.Syncing,
    syncStartedAt: new Date(),
    lastSyncError: null,
  };

  const [upserted] = await database
    .insert(githubAccount)
    .values({ candidateProfileId: input.candidateProfileId, ...identity })
    .onConflictDoUpdate({
      target: githubAccount.candidateProfileId,
      // $onUpdate does not fire inside a conflict set clause, so updatedAt is explicit.
      set: { ...identity, updatedAt: new Date() },
    })
    .returning();

  if (!upserted) {
    throw new GithubPersistenceError(
      `Could not upsert a GitHub account for candidate profile ${input.candidateProfileId}`,
    );
  }
  return upserted;
}
