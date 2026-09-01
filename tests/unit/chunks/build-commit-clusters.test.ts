import { describe, expect, test } from "vitest";
import {
  COMMIT_CLUSTER_MAX_MESSAGES,
  COMMIT_CLUSTER_MIN_COMMITS,
} from "@/lib/constants/chunks";
import { buildCommitClusters } from "@/lib/helpers/chunks/build-commit-clusters";
import type { CommitClusterCandidate } from "@/lib/types/chunks";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Days apart rather than hours, so a run never straddles a quarter boundary.
function buildCommits(
  githubRepositoryId: string,
  isoStart: string,
  count: number,
): CommitClusterCandidate[] {
  const start = new Date(isoStart).getTime();

  return Array.from({ length: count }, (_, index) => ({
    id: `${githubRepositoryId}-${isoStart}-${index}`,
    githubRepositoryId,
    authoredAt: new Date(start + index * 86_400_000),
  }));
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildCommitClusters", () => {
  test("commits group into one cluster per repository and quarter", () => {
    const grouped = buildCommitClusters([
      ...buildCommits("repo-1", "2024-01-05T00:00:00Z", 6),
      ...buildCommits("repo-1", "2024-04-05T00:00:00Z", 7),
      ...buildCommits("repo-2", "2024-01-05T00:00:00Z", 8),
    ]);

    expect(grouped.clusters).toHaveLength(3);
    expect(grouped.undersizedCount).toBe(0);
    expect(
      grouped.clusters.map((cluster) => [
        cluster.githubRepositoryId,
        cluster.windowKey,
        cluster.commitCount,
      ]),
    ).toEqual([
      ["repo-2", "2024-Q1", 8],
      ["repo-1", "2024-Q2", 7],
      ["repo-1", "2024-Q1", 6],
    ]);
  });

  // A quarter holding a handful of commits is maintenance, and the repository
  // summary chunk already says the repository exists.
  test("a window under the size floor is dropped and counted", () => {
    const grouped = buildCommitClusters([
      ...buildCommits("repo-1", "2024-01-05T00:00:00Z", 6),
      ...buildCommits("repo-1", "2024-04-05T00:00:00Z", COMMIT_CLUSTER_MIN_COMMITS - 1),
    ]);

    expect(grouped.clusters).toHaveLength(1);
    expect(grouped.clusters[0]?.windowKey).toBe("2024-Q1");
    expect(grouped.undersizedCount).toBe(1);
  });

  test("a window exactly at the floor is kept", () => {
    const grouped = buildCommitClusters(
      buildCommits("repo-1", "2024-01-05T00:00:00Z", COMMIT_CLUSTER_MIN_COMMITS),
    );

    expect(grouped.clusters).toHaveLength(1);
    expect(grouped.undersizedCount).toBe(0);
  });

  test("commitCount counts the whole window while selection stops at the cap", () => {
    const overCap = COMMIT_CLUSTER_MAX_MESSAGES + 10;
    const grouped = buildCommitClusters(
      // One per hour, so all of them land inside a single quarter.
      Array.from({ length: overCap }, (_, index) => ({
        id: `commit-${String(index).padStart(3, "0")}`,
        githubRepositoryId: "repo-1",
        authoredAt: new Date(
          new Date("2024-01-05T00:00:00Z").getTime() + index * 3_600_000,
        ),
      })),
    );
    const [cluster] = grouped.clusters;

    expect(cluster?.commitCount).toBe(overCap);
    expect(cluster?.selectedCommitIds).toHaveLength(COMMIT_CLUSTER_MAX_MESSAGES);
    // Most recent first, so a capped window is described by the work that ended it.
    expect(cluster?.selectedCommitIds[0]).toBe(
      `commit-${String(overCap - 1).padStart(3, "0")}`,
    );
    expect(cluster?.latestAuthoredAt).toEqual(
      new Date(
        new Date("2024-01-05T00:00:00Z").getTime() + (overCap - 1) * 3_600_000,
      ),
    );
  });

  // A wobbling order would cap a different set each run, pruning a chunk and
  // re-paying for its summary forever.
  test("equal-sized clusters order deterministically", () => {
    const commits = [
      ...buildCommits("repo-b", "2024-01-05T00:00:00Z", 6),
      ...buildCommits("repo-a", "2024-01-05T00:00:00Z", 6),
      ...buildCommits("repo-a", "2024-04-05T00:00:00Z", 6),
    ];
    const forward = buildCommitClusters(commits);
    const reversed = buildCommitClusters([...commits].reverse());

    expect(
      forward.clusters.map((cluster) => [
        cluster.githubRepositoryId,
        cluster.windowKey,
      ]),
    ).toEqual([
      ["repo-a", "2024-Q2"],
      ["repo-a", "2024-Q1"],
      ["repo-b", "2024-Q1"],
    ]);
    expect(reversed.clusters).toEqual(forward.clusters);
  });

  test("no commits produce no clusters", () => {
    expect(buildCommitClusters([])).toEqual({
      clusters: [],
      undersizedCount: 0,
    });
  });
});
