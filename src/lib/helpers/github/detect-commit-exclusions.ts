import {
  GITHUB_BULK_IMPORT_ADDITION_LIMIT,
  GITHUB_BULK_IMPORT_FILE_LIMIT,
  GITHUB_DAILY_COMMIT_LIMIT,
} from "@/lib/constants/github";
import { GithubCommitExclusionReason } from "@/lib/enums/github";
import type {
  CommitExclusion,
  CommitExclusionCandidate,
} from "@/lib/types/github";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function resolveExclusionReason(
  commit: CommitExclusionCandidate,
  commitsAuthoredThatDay: number,
): GithubCommitExclusionReason | null {
  if (commit.additions > GITHUB_BULK_IMPORT_ADDITION_LIMIT) {
    return GithubCommitExclusionReason.BulkImport;
  }
  // A null count means GitHub timed out computing it, not that no files changed.
  if (
    commit.changedFileCount !== null &&
    commit.changedFileCount > GITHUB_BULK_IMPORT_FILE_LIMIT
  ) {
    return GithubCommitExclusionReason.BulkImport;
  }
  if (commitsAuthoredThatDay > GITHUB_DAILY_COMMIT_LIMIT) {
    return GithubCommitExclusionReason.ImplausibleCadence;
  }
  return null;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Discount commits that read as imports rather than authored work. Cadence is
 * counted account-wide, since a bulk import spread over many repositories in one
 * day is still one import.
 */
export function detectCommitExclusions(
  commits: CommitExclusionCandidate[],
): CommitExclusion[] {
  const commitsByDay = new Map<string, number>();
  for (const commit of commits) {
    const day = commit.authoredAt.toISOString().slice(0, 10);
    commitsByDay.set(day, (commitsByDay.get(day) ?? 0) + 1);
  }

  return commits.flatMap((commit) => {
    const day = commit.authoredAt.toISOString().slice(0, 10);
    const reason = resolveExclusionReason(
      commit,
      commitsByDay.get(day) ?? 0,
    );
    if (reason === null) return [];
    return [
      {
        githubRepositoryId: commit.githubRepositoryId,
        sha: commit.sha,
        reason,
      },
    ];
  });
}
