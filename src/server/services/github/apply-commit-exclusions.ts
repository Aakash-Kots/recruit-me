import { eq, inArray } from "drizzle-orm";
import { GithubCommitExclusionReason } from "@/lib/enums/github";
import { detectCommitExclusions } from "@/lib/helpers/github/detect-commit-exclusions";
import { db, type DbOrTransaction } from "@/server/db/client";
import { githubCommit, githubRepository } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ApplyCommitExclusionsInput = {
  githubAccountId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Runs over the account's whole history rather than the newly-synced pages,
// because cadence is a property of a day and a resync can add to a day already
// stored. Rows are marked, never deleted, so a disputed verdict stays auditable.
/** Re-evaluate every exclusion rule for an account and rewrite the reasons. */
export async function applyCommitExclusions(
  input: ApplyCommitExclusionsInput,
): Promise<number> {
  const database = input.database ?? db;

  return database.transaction(async (transaction) => {
    const commits = await transaction
      .select({
        id: githubCommit.id,
        githubRepositoryId: githubCommit.githubRepositoryId,
        sha: githubCommit.sha,
        authoredAt: githubCommit.authoredAt,
        additions: githubCommit.additions,
        changedFileCount: githubCommit.changedFileCount,
      })
      .from(githubCommit)
      .innerJoin(
        githubRepository,
        eq(githubRepository.id, githubCommit.githubRepositoryId),
      )
      .where(eq(githubRepository.githubAccountId, input.githubAccountId));

    if (commits.length === 0) return 0;

    const exclusions = detectCommitExclusions(
      commits.map((commit) => ({
        githubRepositoryId: commit.githubRepositoryId,
        sha: commit.sha,
        authoredAt: commit.authoredAt,
        additions: commit.additions,
        changedFileCount: commit.changedFileCount,
      })),
    );

    // Cleared first so a threshold change or a newly-quiet day can un-exclude.
    await transaction
      .update(githubCommit)
      .set({ exclusionReason: null })
      .where(
        inArray(
          githubCommit.id,
          commits.map((commit) => commit.id),
        ),
      );

    const idsBySha = new Map(
      commits.map((commit) => [
        `${commit.githubRepositoryId}:${commit.sha}`,
        commit.id,
      ]),
    );

    for (const reason of Object.values(GithubCommitExclusionReason)) {
      const ids = exclusions
        .filter((exclusion) => exclusion.reason === reason)
        .flatMap((exclusion) => {
          const id = idsBySha.get(
            `${exclusion.githubRepositoryId}:${exclusion.sha}`,
          );
          return id === undefined ? [] : [id];
        });
      if (ids.length === 0) continue;

      await transaction
        .update(githubCommit)
        .set({ exclusionReason: reason })
        .where(inArray(githubCommit.id, ids));
    }

    return exclusions.length;
  });
}
