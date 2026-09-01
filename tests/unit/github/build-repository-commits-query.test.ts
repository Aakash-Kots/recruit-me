import { describe, expect, test } from "vitest";
import { GITHUB_COMMIT_PAGE_SIZE } from "@/lib/constants/github";
import { buildRepositoryCommitsQuery } from "@/lib/helpers/github/build-repository-commits-query";
import type { RepositoryCommitSyncTarget } from "@/lib/types/github";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const AUTHOR_ID = "MDQ6VXNlcjEyMzQ1";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildTarget(
  overrides: Partial<RepositoryCommitSyncTarget> = {},
): RepositoryCommitSyncTarget {
  return {
    githubRepositoryId: "repository-1",
    githubRepoId: "987654",
    ownerLogin: "acme",
    name: "gateway",
    historySince: null,
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildRepositoryCommitsQuery aliasing", () => {
  test("each repository gets a distinct alias mapped back to its row", () => {
    const { aliases } = buildRepositoryCommitsQuery({
      repositories: [
        buildTarget(),
        buildTarget({ githubRepositoryId: "repository-2", githubRepoId: "42" }),
      ],
      authorId: AUTHOR_ID,
      cursorsByRepositoryId: {},
    });

    expect(new Set(aliases.map((alias) => alias.alias)).size).toBe(2);
    expect(aliases.map((alias) => alias.githubRepositoryId)).toEqual([
      "repository-1",
      "repository-2",
    ]);
  });

  test("aliases are stable across calls for the same repository", () => {
    const build = () =>
      buildRepositoryCommitsQuery({
        repositories: [buildTarget()],
        authorId: AUTHOR_ID,
        cursorsByRepositoryId: {},
      }).aliases;

    expect(build()).toEqual(build());
  });

  test("aliases contain only characters GraphQL accepts", () => {
    const { aliases } = buildRepositoryCommitsQuery({
      repositories: [buildTarget({ githubRepoId: "R_kgDO-Ab=" })],
      authorId: AUTHOR_ID,
      cursorsByRepositoryId: {},
    });

    expect(aliases.at(0)?.alias).toMatch(/^[A-Za-z_]\w*$/);
  });
});

describe("buildRepositoryCommitsQuery variables", () => {
  test("owner and name travel as variables, never interpolated", () => {
    const { query, variables } = buildRepositoryCommitsQuery({
      repositories: [buildTarget({ name: "gate\"way" })],
      authorId: AUTHOR_ID,
      cursorsByRepositoryId: {},
    });

    expect(query).not.toContain("gate");
    expect(Object.values(variables)).toContain('gate"way');
  });

  test("page size is pinned to the GraphQL maximum", () => {
    const { variables } = buildRepositoryCommitsQuery({
      repositories: [buildTarget()],
      authorId: AUTHOR_ID,
      cursorsByRepositoryId: {},
    });

    expect(variables.pageSize).toBe(GITHUB_COMMIT_PAGE_SIZE);
    expect(variables.authorId).toBe(AUTHOR_ID);
  });

  test("a first sync sends a null since rather than omitting the variable", () => {
    const { aliases, variables } = buildRepositoryCommitsQuery({
      repositories: [buildTarget()],
      authorId: AUTHOR_ID,
      cursorsByRepositoryId: {},
    });
    const alias = aliases.at(0)?.alias;

    expect(variables[`since_${alias}`]).toBeNull();
    expect(variables[`cursor_${alias}`]).toBeNull();
  });

  test("a resync sends the stored watermark as an ISO timestamp", () => {
    const { aliases, variables } = buildRepositoryCommitsQuery({
      repositories: [buildTarget({ historySince: "2026-01-02T03:04:05.000Z" })],
      authorId: AUTHOR_ID,
      cursorsByRepositoryId: {},
    });

    expect(variables[`since_${aliases.at(0)?.alias}`]).toBe(
      "2026-01-02T03:04:05.000Z",
    );
  });

  test("a supplied cursor is passed through for that repository only", () => {
    const { aliases, variables } = buildRepositoryCommitsQuery({
      repositories: [
        buildTarget(),
        buildTarget({ githubRepositoryId: "repository-2", githubRepoId: "42" }),
      ],
      authorId: AUTHOR_ID,
      cursorsByRepositoryId: { "repository-1": "cursor-abc" },
    });

    expect(variables[`cursor_${aliases.at(0)?.alias}`]).toBe("cursor-abc");
    expect(variables[`cursor_${aliases.at(1)?.alias}`]).toBeNull();
  });
});

describe("buildRepositoryCommitsQuery shape", () => {
  test("declares every variable it references", () => {
    const { query, variables } = buildRepositoryCommitsQuery({
      repositories: [
        buildTarget(),
        buildTarget({ githubRepositoryId: "repository-2", githubRepoId: "42" }),
      ],
      authorId: AUTHOR_ID,
      cursorsByRepositoryId: {},
    });
    const declared = new Set(
      [...query.matchAll(/\$(\w+):/g)].map((match) => match[1]),
    );

    expect([...Object.keys(variables)].every((name) => declared.has(name))).toBe(
      true,
    );
  });

  test("requests rate-limit accounting so the next query can preflight", () => {
    const { query } = buildRepositoryCommitsQuery({
      repositories: [buildTarget()],
      authorId: AUTHOR_ID,
      cursorsByRepositoryId: {},
    });

    expect(query).toContain("rateLimit");
    expect(query).toContain("resetAt");
  });

  test("filters on author, never committer", () => {
    const { query } = buildRepositoryCommitsQuery({
      repositories: [buildTarget()],
      authorId: AUTHOR_ID,
      cursorsByRepositoryId: {},
    });

    expect(query).toContain("author: { id: $authorId }");
    expect(query).not.toContain("committer:");
  });
});
