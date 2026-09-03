import { eq, sql } from "drizzle-orm";
import { GITHUB_COMMIT_MESSAGE_LIMIT } from "@/lib/constants/github";
import type { IngestedCommit } from "@/lib/types/github";
import { db, type DbOrTransaction } from "@/server/db/client";
import { githubCommit, githubRepository } from "@/server/db/schema";
import { toCandidateCommitCount } from "@/server/services/github/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PersistRepositoryCommitsInput = {
  githubRepositoryId: string;
  commits: IngestedCommit[];
  /** Commits on the default branch by anyone, for weighting the candidate's share. */
  totalCommitCount: number;
  /** True when a cap stopped the fetch, so the stored count is a floor. */
  commitHistoryTruncated: boolean;
  /** Advances only once every page for this repository has been stored. */
  commitsSyncedThroughAt: Date | null;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Commits are upserted, never deleted and reinserted, so the ids that claim
// verdicts cite stay stable across resyncs.
/** Store a repository's candidate-authored commits and advance its sync watermark. */
export async function persistRepositoryCommits(
  input: PersistRepositoryCommitsInput,
): Promise<void> {
  const database = input.database ?? db;

  await database.transaction(async (transaction) => {
    if (input.commits.length > 0) {
      await transaction
        .insert(githubCommit)
        .values(
          input.commits.map((commit) => ({
            githubRepositoryId: input.githubRepositoryId,
            sha: commit.sha,
            message: commit.message.slice(0, GITHUB_COMMIT_MESSAGE_LIMIT),
            authoredAt: commit.authoredAt,
            committedAt: commit.committedAt,
            additions: commit.additions,
            deletions: commit.deletions,
            changedFileCount: commit.changedFileCount,
          })),
        )
        .onConflictDoUpdate({
          target: [githubCommit.githubRepositoryId, githubCommit.sha],
          // An amended commit keeps its sha but can change its stats.
          set: {
            message: sql`excluded.message`,
            authoredAt: sql`excluded.authored_at`,
            committedAt: sql`excluded.committed_at`,
            additions: sql`excluded.additions`,
            deletions: sql`excluded.deletions`,
            changedFileCount: sql`excluded.changed_file_count`,
          },
        });
    }

    await transaction
      .update(githubRepository)
      .set({
        totalCommitCount: input.totalCommitCount,
        // Provisional: cadence is a property of a whole day across every
        // repository, so applyCommitExclusions recomputes this once it can know it.
        candidateCommitCount: toCandidateCommitCount(input.githubRepositoryId),
        commitHistoryTruncated: input.commitHistoryTruncated,
        commitsSyncedThroughAt: input.commitsSyncedThroughAt,
        updatedAt: new Date(),
      })
      .where(eq(githubRepository.id, input.githubRepositoryId));
  });
}
