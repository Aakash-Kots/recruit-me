import { and, desc, eq, gt, isNull, or } from "drizzle-orm";
import {
  GITHUB_COMMIT_SYNC_OVERLAP_DAYS,
  GITHUB_COMMIT_SYNCED_REPOSITORY_LIMIT,
} from "@/lib/constants/github";
import type { RepositoryCommitSyncTarget } from "@/lib/types/github";
import { db, type DbOrTransaction } from "@/server/db/client";
import { githubRepository } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListRepositoriesForCommitSyncInput = {
  githubAccountId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Only commit history is capped; metadata is stored for every repository, so a
// profile never under-reports how many repositories a candidate has.
/** Repositories with commits to fetch, most recently pushed first. */
export async function listRepositoriesForCommitSync(
  input: ListRepositoriesForCommitSyncInput,
): Promise<RepositoryCommitSyncTarget[]> {
  const database = input.database ?? db;
  const overlapMs = GITHUB_COMMIT_SYNC_OVERLAP_DAYS * 24 * 60 * 60 * 1_000;

  const rows = await database
    .select({
      githubRepositoryId: githubRepository.id,
      githubRepoId: githubRepository.githubRepoId,
      ownerLogin: githubRepository.ownerLogin,
      name: githubRepository.name,
      commitsSyncedThroughAt: githubRepository.commitsSyncedThroughAt,
    })
    .from(githubRepository)
    .where(
      and(
        eq(githubRepository.githubAccountId, input.githubAccountId),
        or(
          isNull(githubRepository.commitsSyncedThroughAt),
          gt(githubRepository.pushedAt, githubRepository.commitsSyncedThroughAt),
        ),
      ),
    )
    .orderBy(desc(githubRepository.pushedAt))
    .limit(GITHUB_COMMIT_SYNCED_REPOSITORY_LIMIT);

  return rows.map(({ commitsSyncedThroughAt, ...target }) => ({
    ...target,
    historySince:
      commitsSyncedThroughAt === null
        ? null
        : new Date(commitsSyncedThroughAt.getTime() - overlapMs).toISOString(),
  }));
}
