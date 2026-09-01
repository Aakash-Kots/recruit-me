import { GITHUB_COMMIT_BATCH_SIZE } from "@/lib/constants/github";
import type { RepositoryCommitSyncTarget } from "@/lib/types/github";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Split repositories into the fixed-size groups one aliased commit query can
 * carry. Order is preserved, because the workflow derives step ids from it.
 */
export function batchRepositoriesForCommitSync(
  repositories: RepositoryCommitSyncTarget[],
): RepositoryCommitSyncTarget[][] {
  return Array.from(
    { length: Math.ceil(repositories.length / GITHUB_COMMIT_BATCH_SIZE) },
    (_, batchIndex) =>
      repositories.slice(
        batchIndex * GITHUB_COMMIT_BATCH_SIZE,
        batchIndex * GITHUB_COMMIT_BATCH_SIZE + GITHUB_COMMIT_BATCH_SIZE,
      ),
  );
}
