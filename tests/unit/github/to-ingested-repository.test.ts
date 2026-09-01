import { describe, expect, test } from "vitest";
import { toIngestedRepository } from "@/lib/helpers/github/to-ingested-repository";
import type { GithubRepositoryNode } from "@/lib/types/github";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildNode(
  overrides: Partial<GithubRepositoryNode> = {},
): GithubRepositoryNode {
  return {
    databaseId: 1352900238,
    name: "recruit-me",
    owner: { login: "Aakash-Kots" },
    description: null,
    isFork: false,
    isPrivate: true,
    isArchived: false,
    stargazerCount: 0,
    pushedAt: "2026-09-01T04:43:27Z",
    primaryLanguage: { name: "TypeScript" },
    repositoryTopics: { nodes: [{ topic: { name: "hiring" } }] },
    languages: {
      edges: [
        { size: 143660, node: { name: "TypeScript" } },
        { size: 6104, node: { name: "CSS" } },
      ],
    },
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toIngestedRepository", () => {
  test("owner and name stay separate so org repositories keep their owner", () => {
    const repository = toIngestedRepository(buildNode());

    expect(repository.ownerLogin).toBe("Aakash-Kots");
    expect(repository.name).toBe("recruit-me");
  });

  test("the numeric id becomes the stable string key", () => {
    expect(toIngestedRepository(buildNode()).githubRepoId).toBe("1352900238");
  });

  test("topics and languages are flattened", () => {
    const repository = toIngestedRepository(buildNode());

    expect(repository.topics).toEqual(["hiring"]);
    expect(repository.languages).toEqual([
      { language: "TypeScript", byteCount: 143660 },
      { language: "CSS", byteCount: 6104 },
    ]);
  });

  test("a repository with no language reports null rather than a placeholder", () => {
    const repository = toIngestedRepository(
      buildNode({ primaryLanguage: null, languages: { edges: [] } }),
    );

    expect(repository.primaryLanguage).toBeNull();
    expect(repository.languages).toEqual([]);
  });

  test("an empty repository has no pushedAt", () => {
    expect(toIngestedRepository(buildNode({ pushedAt: null })).pushedAt).toBeNull();
  });

  test("pushedAt is parsed into a Date", () => {
    expect(toIngestedRepository(buildNode()).pushedAt).toEqual(
      new Date("2026-09-01T04:43:27Z"),
    );
  });

  test("forks are carried through so their absence of commits stays auditable", () => {
    expect(toIngestedRepository(buildNode({ isFork: true })).isFork).toBe(true);
  });
});
