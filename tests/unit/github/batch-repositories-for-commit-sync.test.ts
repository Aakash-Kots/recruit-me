import { describe, expect, test } from "vitest";
import { GITHUB_COMMIT_BATCH_SIZE } from "@/lib/constants/github";
import { batchRepositoriesForCommitSync } from "@/lib/helpers/github/batch-repositories-for-commit-sync";
import type { RepositoryCommitSyncTarget } from "@/lib/types/github";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildTargets(count: number): RepositoryCommitSyncTarget[] {
  return Array.from({ length: count }, (_, index) => ({
    githubRepositoryId: `repository-${index}`,
    githubRepoId: `${index}`,
    ownerLogin: "acme",
    name: `service-${index}`,
    historySince: null,
  }));
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("batchRepositoriesForCommitSync", () => {
  test("no repositories produces no batches", () => {
    expect(batchRepositoriesForCommitSync([])).toEqual([]);
  });

  test("every batch is within the query's safe size", () => {
    const batches = batchRepositoriesForCommitSync(buildTargets(23));

    expect(
      batches.every((batch) => batch.length <= GITHUB_COMMIT_BATCH_SIZE),
    ).toBe(true);
  });

  test("no repository is dropped or duplicated", () => {
    const targets = buildTargets(23);
    const batched = batchRepositoriesForCommitSync(targets).flat();

    expect(batched).toEqual(targets);
  });

  test("a partial final batch is kept rather than padded", () => {
    const batches = batchRepositoriesForCommitSync(
      buildTargets(GITHUB_COMMIT_BATCH_SIZE + 1),
    );

    expect(batches).toHaveLength(2);
    expect(batches.at(-1)).toHaveLength(1);
  });

  test("an exact multiple produces no trailing empty batch", () => {
    const batches = batchRepositoriesForCommitSync(
      buildTargets(GITHUB_COMMIT_BATCH_SIZE * 3),
    );

    expect(batches).toHaveLength(3);
    expect(batches.some((batch) => batch.length === 0)).toBe(false);
  });

  test("ordering is preserved, since step ids derive from it", () => {
    const batches = batchRepositoriesForCommitSync(buildTargets(12));

    expect(batches.at(0)?.at(0)?.githubRepositoryId).toBe("repository-0");
    expect(batches.at(-1)?.at(-1)?.githubRepositoryId).toBe("repository-11");
  });
});
