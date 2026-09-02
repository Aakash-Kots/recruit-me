import { describe, expect, test } from "vitest";
import { SEARCH_RESULT_REPOSITORY_LIMIT } from "@/lib/constants/search";
import { rankCandidateRepositories } from "@/lib/helpers/search/rank-candidate-repositories";
import type { CandidateRepository } from "@/lib/types/search";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

type RepositoryOverrides = {
  githubRepositoryId: string;
  candidateCommitCount?: number;
  lastActiveAt?: Date | null;
  stargazerCount?: number;
  isMatched?: boolean;
};

function buildRepository(
  overrides: RepositoryOverrides,
): CandidateRepository {
  return {
    candidateProfileId: "candidate-1",
    githubRepositoryId: overrides.githubRepositoryId,
    ownerLogin: "dana",
    name: overrides.githubRepositoryId,
    description: null,
    languages: [],
    topics: [],
    stargazerCount: overrides.stargazerCount ?? 0,
    candidateCommitCount: overrides.candidateCommitCount ?? 0,
    lastActiveAt: overrides.lastActiveAt ?? null,
    isMatched: overrides.isMatched ?? false,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("rankCandidateRepositories", () => {
  // Being part of this query's answer is a stronger claim on the top row than
  // any amount of work in a repository the query never touched.
  test("a matched repository outranks a busier unmatched one", () => {
    const ranked = rankCandidateRepositories([
      buildRepository({ githubRepositoryId: "busy", candidateCommitCount: 900 }),
      buildRepository({
        githubRepositoryId: "matched",
        candidateCommitCount: 3,
        isMatched: true,
      }),
    ]);

    expect(ranked.map((repository) => repository.githubRepositoryId)).toEqual([
      "matched",
      "busy",
    ]);
  });

  // Stars measure a repository's reach, not this candidate's work.
  test("stars never move an ordering", () => {
    const ranked = rankCandidateRepositories([
      buildRepository({
        githubRepositoryId: "famous",
        candidateCommitCount: 2,
        stargazerCount: 40_000,
      }),
      buildRepository({ githubRepositoryId: "theirs", candidateCommitCount: 3 }),
    ]);

    expect(ranked[0]?.githubRepositoryId).toBe("theirs");
  });

  test("a repository GitHub never dated sorts last among equals", () => {
    const ranked = rankCandidateRepositories([
      buildRepository({ githubRepositoryId: "undated", lastActiveAt: null }),
      buildRepository({
        githubRepositoryId: "dated",
        lastActiveAt: new Date("2025-08-01T00:00:00.000Z"),
      }),
    ]);

    expect(ranked[0]?.githubRepositoryId).toBe("dated");
  });

  // Without this, two identical searches return two differently ordered cards.
  test("fully tied repositories are ordered by id", () => {
    const ranked = rankCandidateRepositories([
      buildRepository({ githubRepositoryId: "b" }),
      buildRepository({ githubRepositoryId: "a" }),
    ]);

    expect(ranked.map((repository) => repository.githubRepositoryId)).toEqual([
      "a",
      "b",
    ]);
  });

  test("the list is capped at what one card can carry", () => {
    const ranked = rankCandidateRepositories(
      Array.from({ length: SEARCH_RESULT_REPOSITORY_LIMIT + 3 }, (_, index) =>
        buildRepository({ githubRepositoryId: `repository-${index}` }),
      ),
    );

    expect(ranked).toHaveLength(SEARCH_RESULT_REPOSITORY_LIMIT);
  });
});
