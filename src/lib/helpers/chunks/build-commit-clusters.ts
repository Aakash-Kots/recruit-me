import {
  COMMIT_CLUSTER_MAX_MESSAGES,
  COMMIT_CLUSTER_MIN_COMMITS,
} from "@/lib/constants/chunks";
import { toCommitClusterSourceId } from "@/lib/helpers/chunks/to-commit-cluster-source-id";
import { toCommitQuarterKey } from "@/lib/helpers/chunks/to-commit-quarter-key";
import type {
  CommitCluster,
  CommitClusterCandidate,
  CommitClusterGrouping,
} from "@/lib/types/chunks";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CommitClusterGroup = {
  githubRepositoryId: string;
  windowKey: string;
  commits: CommitClusterCandidate[];
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Group commits into repository quarters, discarding windows too small to be
 * worth describing. The returned order is total, so two runs over the same
 * history always cap the same clusters rather than pruning and re-paying.
 */
export function buildCommitClusters(
  candidates: CommitClusterCandidate[],
): CommitClusterGrouping {
  const groups = new Map<string, CommitClusterGroup>();

  for (const candidate of candidates) {
    const windowKey = toCommitQuarterKey(candidate.authoredAt);
    const sourceId = toCommitClusterSourceId({
      githubRepositoryId: candidate.githubRepositoryId,
      windowKey,
    });
    const group = groups.get(sourceId) ?? {
      githubRepositoryId: candidate.githubRepositoryId,
      windowKey,
      commits: [],
    };

    group.commits.push(candidate);
    groups.set(sourceId, group);
  }

  const clusters = [...groups.values()]
    .filter((group) => group.commits.length >= COMMIT_CLUSTER_MIN_COMMITS)
    .map<CommitCluster>((group) => ({
      githubRepositoryId: group.githubRepositoryId,
      windowKey: group.windowKey,
      commitCount: group.commits.length,
      latestAuthoredAt: new Date(
        Math.max(...group.commits.map((commit) => commit.authoredAt.getTime())),
      ),
      // Most recent first, so a window past the cap is described by the work that
      // ended it rather than by whatever the database happened to return first.
      selectedCommitIds: [...group.commits]
        .sort(
          (left, right) =>
            right.authoredAt.getTime() - left.authoredAt.getTime() ||
            left.id.localeCompare(right.id),
        )
        .slice(0, COMMIT_CLUSTER_MAX_MESSAGES)
        .map((commit) => commit.id),
    }))
    .sort(
      (left, right) =>
        right.commitCount - left.commitCount ||
        right.windowKey.localeCompare(left.windowKey) ||
        left.githubRepositoryId.localeCompare(right.githubRepositoryId),
    );

  return {
    clusters,
    undersizedCount: groups.size - clusters.length,
  };
}
