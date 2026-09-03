import {
  GITHUB_COMMIT_PAGE_SIZE,
  GITHUB_REPOSITORY_COMMIT_LIMIT,
} from "@/lib/constants/github";
import { GithubTransientError } from "@/lib/errors/github";
import { buildRepositoryCommitsQuery } from "@/lib/helpers/github/build-repository-commits-query";
import { toIngestedCommit } from "@/lib/helpers/github/to-ingested-commit";
import type {
  GithubCommitNode,
  GithubRateLimitStatus,
  IngestedCommit,
  RepositoryCommitSyncTarget,
} from "@/lib/types/github";
import { githubGraphqlRequest } from "@/server/github/graphql-client";
import { findGithubAccountToken } from "@/server/services/github/find-github-account-token";
import { persistRepositoryCommits } from "@/server/services/github/persist-repository-commits";
import { assertRateLimitHeadroom } from "./assert-rate-limit-headroom";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SyncRepositoryCommitsActivityInput = {
  candidateProfileId: string;
  viewerNodeId: string;
  viewerDatabaseId: string;
  repositories: RepositoryCommitSyncTarget[];
  /**
   * ISO instant the repository listing read `pushedAt` at. The watermark advances
   * to this rather than to the persist time: a push landing between the listing
   * and the write would otherwise sort before the watermark and be skipped on
   * every future run, losing those commits permanently.
   */
  repositoriesObservedAt: string;
};

type SyncRepositoryCommitsActivityResult = {
  commitCount: number;
  skippedRepositoryCount: number;
};

type RepositoryCommitsNode = {
  defaultBranchRef: {
    target: {
      totalHistory: { totalCount: number };
      history: {
        pageInfo: { hasNextPage: boolean; endCursor: string | null };
        nodes: (GithubCommitNode | null)[];
      };
    } | null;
  } | null;
};

type RepositoryCommitsResponse = Record<
  string,
  RepositoryCommitsNode | GithubRateLimitStatus | null
>;

type CollectedBatch = {
  collected: Map<string, CollectedRepository>;
  /** Answered with a null node: deleted or gone private, so counts must stand. */
  skippedRepositoryIds: Set<string>;
  /** Answered with no default branch, so there is genuinely nothing to fetch. */
  emptyRepositoryIds: Set<string>;
};

type CollectedRepository = {
  commits: IngestedCommit[];
  totalCommitCount: number;
  // Persisted rather than only warned about: evidence gathering has to tell a
  // capped history from a complete one, and the stored count alone cannot.
  /** True when pages remained that the cap or the page guard stopped fetching. */
  isTruncated: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MAX_PAGES_PER_REPOSITORY = Math.ceil(
  GITHUB_REPOSITORY_COMMIT_LIMIT / GITHUB_COMMIT_PAGE_SIZE,
);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function readRepositoryNode(
  response: RepositoryCommitsResponse,
  alias: string,
): RepositoryCommitsNode | null {
  const value = response[alias];
  if (value === null || value === undefined) return null;
  return "defaultBranchRef" in value ? value : null;
}

async function collectBatchCommits(
  input: SyncRepositoryCommitsActivityInput,
  accessToken: string,
): Promise<CollectedBatch> {
  const collected = new Map<string, CollectedRepository>();
  // Sets rather than counters: a repository that answers on one page and then
  // stops answering on the next would otherwise be counted once per page.
  const skippedRepositoryIds = new Set<string>();
  const emptyRepositoryIds = new Set<string>();
  const cursors: Record<string, string | null> = {};
  let active = input.repositories;
  let page = 0;

  while (active.length > 0 && page < MAX_PAGES_PER_REPOSITORY) {
    const { query, variables, aliases } = buildRepositoryCommitsQuery({
      repositories: active,
      authorId: input.viewerNodeId,
      cursorsByRepositoryId: cursors,
    });

    const { data, skipped, rateLimit } =
      await githubGraphqlRequest<RepositoryCommitsResponse>({
        query,
        variables,
        accessToken,
      });

    assertRateLimitHeadroom(rateLimit);

    for (const pathError of skipped) {
      console.warn(
        `[github] Skipped ${pathError.path}: ${pathError.type} ${pathError.message}`,
      );
    }

    const stillActive: RepositoryCommitSyncTarget[] = [];
    for (const { alias, githubRepositoryId } of aliases) {
      const repository = active.find(
        (target) => target.githubRepositoryId === githubRepositoryId,
      );
      if (repository === undefined) continue;

      const node = readRepositoryNode(data, alias);
      const target = node?.defaultBranchRef?.target;
      // A null node went private or was deleted and must keep its stored counts;
      // a null target is a branchless repository that genuinely has no commits.
      if (target === null || target === undefined) {
        if (node === null) skippedRepositoryIds.add(githubRepositoryId);
        else emptyRepositoryIds.add(githubRepositoryId);
        continue;
      }

      const existing = collected.get(githubRepositoryId) ?? {
        commits: [],
        totalCommitCount: target.totalHistory.totalCount,
        isTruncated: false,
      };
      const commits = [
        ...existing.commits,
        ...target.history.nodes
          .filter((node): node is GithubCommitNode => node !== null)
          .flatMap((node) => {
            const commit = toIngestedCommit(node, input.viewerDatabaseId);
            return commit === null ? [] : [commit];
          }),
      ];

      const hasMore = target.history.pageInfo.hasNextPage;
      const isCapped = hasMore && commits.length >= GITHUB_REPOSITORY_COMMIT_LIMIT;
      collected.set(githubRepositoryId, {
        commits,
        totalCommitCount: target.totalHistory.totalCount,
        isTruncated: existing.isTruncated || isCapped,
      });

      if (hasMore && !isCapped) {
        cursors[githubRepositoryId] = target.history.pageInfo.endCursor;
        stillActive.push(repository);
      } else if (isCapped) {
        console.warn(
          `[github] Commit history capped at ${GITHUB_REPOSITORY_COMMIT_LIMIT} for repository ${repository.ownerLogin}/${repository.name}`,
        );
      }
    }

    active = stillActive;
    page += 1;
  }

  // Reachable when pages come back short of the maximum, so the per-repository
  // cap never fires but the page guard does. Truncation must never be silent.
  for (const repository of active) {
    const entry = collected.get(repository.githubRepositoryId);
    if (entry) {
      collected.set(repository.githubRepositoryId, {
        ...entry,
        isTruncated: true,
      });
    }
    console.warn(
      `[github] Commit history truncated by the page guard for repository ${repository.ownerLogin}/${repository.name}`,
    );
  }

  return { collected, skippedRepositoryIds, emptyRepositoryIds };
}

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// A transient failure here is almost always response size, so retrying the same
// shape just fails again. Halving until a batch succeeds is the actual fix, and
// it is safe to redo work because every write is an upsert.
/** Fetch and store one batch of repositories' candidate-authored commits. */
export async function executeSyncRepositoryCommitsActivity(
  input: SyncRepositoryCommitsActivityInput,
): Promise<SyncRepositoryCommitsActivityResult> {
  try {
    const token = await findGithubAccountToken({
      candidateProfileId: input.candidateProfileId,
    });

    let result;
    try {
      result = await collectBatchCommits(input, token.accessToken);
    } catch (error) {
      if (
        !(error instanceof GithubTransientError) ||
        input.repositories.length < 2
      ) {
        throw error;
      }
      const middle = Math.ceil(input.repositories.length / 2);
      const halves = await Promise.all([
        executeSyncRepositoryCommitsActivity({
          ...input,
          repositories: input.repositories.slice(0, middle),
        }),
        executeSyncRepositoryCommitsActivity({
          ...input,
          repositories: input.repositories.slice(middle),
        }),
      ]);
      return {
        commitCount: halves.reduce((sum, half) => sum + half.commitCount, 0),
        skippedRepositoryCount: halves.reduce(
          (sum, half) => sum + half.skippedRepositoryCount,
          0,
        ),
      };
    }

    const syncedThroughAt = new Date(input.repositoriesObservedAt);

    let commitCount = 0;
    for (const repository of input.repositories) {
      const entry = result.collected.get(repository.githubRepositoryId);
      if (entry === undefined) {
        // Advanced anyway, or a branchless repository re-enters the commit-sync
        // budget on every run and crowds out ones that do have history.
        if (result.emptyRepositoryIds.has(repository.githubRepositoryId)) {
          await persistRepositoryCommits({
            githubRepositoryId: repository.githubRepositoryId,
            commits: [],
            totalCommitCount: 0,
            commitHistoryTruncated: false,
            commitsSyncedThroughAt: syncedThroughAt,
          });
        }
        continue;
      }

      await persistRepositoryCommits({
        githubRepositoryId: repository.githubRepositoryId,
        commits: entry.commits,
        totalCommitCount: entry.totalCommitCount,
        commitHistoryTruncated: entry.isTruncated,
        commitsSyncedThroughAt: syncedThroughAt,
      });
      commitCount += entry.commits.length;
    }

    return {
      commitCount,
      skippedRepositoryCount: result.skippedRepositoryIds.size,
    };
  } catch (error) {
    throw toInngestError(error);
  }
}
