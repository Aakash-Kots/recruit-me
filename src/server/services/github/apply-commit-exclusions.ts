import { eq, inArray } from "drizzle-orm";
import { GITHUB_COMMIT_UPDATE_BATCH_SIZE } from "@/lib/constants/github";
import { GithubCommitExclusionReason } from "@/lib/enums/github";
import { detectCommitExclusions } from "@/lib/helpers/github/detect-commit-exclusions";
import { db, type DbOrTransaction } from "@/server/db/client";
import { githubCommit, githubRepository } from "@/server/db/schema";
import { toCandidateCommitCount } from "@/server/services/github/helpers";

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
    // Scoped by repository: the same rows, but one parameter each rather than
    // one per commit, which is what keeps this inside the bind ceiling.
    await transaction
      .update(githubCommit)
      .set({ exclusionReason: null })
      .where(
        inArray(githubCommit.githubRepositoryId, [
          ...new Set(commits.map((commit) => commit.githubRepositoryId)),
        ]),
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

      // An account tripping a rule on tens of thousands of commits is exactly
      // the one this runs for, and naming them all exceeds what Postgres binds.
      for (
        let offset = 0;
        offset < ids.length;
        offset += GITHUB_COMMIT_UPDATE_BATCH_SIZE
      ) {
        await transaction
          .update(githubCommit)
          .set({ exclusionReason: reason })
          .where(
            inArray(
              githubCommit.id,
              ids.slice(offset, offset + GITHUB_COMMIT_UPDATE_BATCH_SIZE),
            ),
          );
      }
    }

    // The first point at which every rule has been applied, and one correlated
    // statement, so the parameter count stays at one however much history exists.
    await transaction
      .update(githubRepository)
      .set({ candidateCommitCount: toCandidateCommitCount(githubRepository.id) })
      .where(eq(githubRepository.githubAccountId, input.githubAccountId));

    return exclusions.length;
  });
}
