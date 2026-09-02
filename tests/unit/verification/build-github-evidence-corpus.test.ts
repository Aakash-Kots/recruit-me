import { describe, expect, test } from "vitest";
import { GithubCommitExclusionReason } from "@/lib/enums/github";
import { buildGithubEvidenceCorpus } from "@/lib/helpers/verification/build-github-evidence-corpus";
import type {
  GithubEvidenceRepositoryRow,
  GithubEvidenceSource,
} from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildRepository(
  overrides: Partial<GithubEvidenceRepositoryRow> = {},
): GithubEvidenceRepositoryRow {
  return {
    id: "repo-1",
    ownerLogin: "octocat",
    name: "gateway",
    description: "Payments gateway",
    topics: ["payments"],
    isFork: false,
    isPrivate: false,
    isArchived: false,
    stargazerCount: 12,
    primaryLanguage: "Go",
    commitsSyncedThroughAt: new Date("2026-01-01T00:00:00.000Z"),
    commitHistoryTruncated: false,
    totalCommitCount: 900,
    candidateCommitCount: 214,
    ...overrides,
  };
}

function buildSource(
  overrides: Partial<GithubEvidenceSource> = {},
): GithubEvidenceSource {
  return {
    hasSyncedAccount: true,
    login: "octocat",
    lastSyncedAt: new Date("2026-01-01T00:00:00.000Z"),
    repositoryListTruncated: false,
    repositories: [buildRepository()],
    languages: [
      { githubRepositoryId: "repo-1", language: "Go", byteCount: 400_000 },
    ],
    commits: [],
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildGithubEvidenceCorpus", () => {
  // A verdict must rest on rows a disputing party can be shown, so these are
  // never citable — but a candidate whose work is all private must not read as
  // a candidate with no work, so coverage still counts them.
  test("private repositories are counted in coverage and excluded from evidence", () => {
    const corpus = buildGithubEvidenceCorpus(
      buildSource({
        repositories: [
          buildRepository(),
          buildRepository({ id: "repo-2", isPrivate: true }),
        ],
      }),
    );

    expect(corpus.repositories).toHaveLength(1);
    expect(corpus.coverage.privateRepositoryCount).toBe(1);
    expect(corpus.coverage.repositoryCount).toBe(2);
  });

  test("forks are counted in coverage and excluded from evidence", () => {
    const corpus = buildGithubEvidenceCorpus(
      buildSource({
        repositories: [
          buildRepository(),
          buildRepository({ id: "repo-2", isFork: true }),
        ],
      }),
    );

    expect(corpus.repositories).toHaveLength(1);
    expect(corpus.coverage.forkRepositoryCount).toBe(1);
  });

  // Zero commits in a repository whose history was never fetched means unknown,
  // not inactive. Reading the first as the second is the fairness failure.
  test("repositories whose history was never fetched are reported", () => {
    const corpus = buildGithubEvidenceCorpus(
      buildSource({
        repositories: [
          buildRepository(),
          buildRepository({ id: "repo-2", commitsSyncedThroughAt: null }),
        ],
      }),
    );

    expect(corpus.coverage.commitUnsyncedRepositoryCount).toBe(1);
    expect(corpus.coverage.commitSyncedRepositoryCount).toBe(1);
  });

  test("a capped history is reported rather than inferred from its count", () => {
    const corpus = buildGithubEvidenceCorpus(
      buildSource({
        repositories: [buildRepository({ commitHistoryTruncated: true })],
      }),
    );

    expect(corpus.coverage.commitTruncatedRepositoryCount).toBe(1);
    expect(corpus.repositories[0]?.isCommitHistoryTruncated).toBe(true);
  });

  // GitHub stores its own spelling and the claim stores the candidate's, so the
  // two only ever meet through the alias map both are normalized with.
  test("raw GitHub language names normalize onto claim subjects", () => {
    const corpus = buildGithubEvidenceCorpus(
      buildSource({
        repositories: [buildRepository({ primaryLanguage: "Objective-C" })],
        languages: [
          {
            githubRepositoryId: "repo-1",
            language: "Objective-C",
            byteCount: 400_000,
          },
        ],
      }),
    );

    expect(corpus.repositories[0]?.normalizedLanguages).toContain("objectivec");
    expect(corpus.repositories[0]?.languages[0]?.language).toBe("Objective-C");
  });

  test("ownership is decided by login, case-insensitively", () => {
    const corpus = buildGithubEvidenceCorpus(
      buildSource({
        login: "OctoCat",
        repositories: [
          buildRepository(),
          buildRepository({ id: "repo-2", ownerLogin: "acme" }),
        ],
      }),
    );

    expect(corpus.repositories[0]?.isOwnedByCandidate).toBe(true);
    expect(corpus.repositories[1]?.isOwnedByCandidate).toBe(false);
  });

  test("discounted commits are kept and counted by reason", () => {
    const corpus = buildGithubEvidenceCorpus(
      buildSource({
        commits: [
          {
            id: "a",
            githubRepositoryId: "repo-1",
            authoredAt: new Date("2023-04-11"),
            exclusionReason: null,
          },
          {
            id: "b",
            githubRepositoryId: "repo-1",
            authoredAt: new Date("2023-04-12"),
            exclusionReason: GithubCommitExclusionReason.BulkImport,
          },
        ],
      }),
    );

    expect(corpus.commits).toHaveLength(2);
    expect(corpus.coverage.includedCommitCount).toBe(1);
    expect(corpus.coverage.excludedBulkImportCommitCount).toBe(1);
  });

  test("commits in repositories that are not evidence are dropped", () => {
    const corpus = buildGithubEvidenceCorpus(
      buildSource({
        repositories: [buildRepository({ id: "repo-2", isFork: true })],
        commits: [
          {
            id: "a",
            githubRepositoryId: "repo-2",
            authoredAt: new Date("2023-04-11"),
            exclusionReason: null,
          },
        ],
      }),
    );

    expect(corpus.commits).toHaveLength(0);
  });

  // GitHub has no language for a framework, so these tokens are the only signal
  // a SwiftUI or GraphQL claim can ever match. Splitting on the case boundary
  // alone destroyed the very name being claimed.
  test("a CamelCase name yields the whole word as well as its parts", () => {
    const corpus = buildGithubEvidenceCorpus(
      buildSource({
        repositories: [
          buildRepository({ description: "Built with SwiftUI and GraphQL" }),
        ],
      }),
    );

    const tokens = corpus.repositories[0]?.normalizedTextTokens ?? [];
    expect(tokens).toContain("swiftui");
    expect(tokens).toContain("graphql");
    // The halves still have to survive, or `go-kit` stops matching `kit`.
    expect(tokens).toContain("swift");
    expect(tokens).toContain("ui");
  });

  test("a candidate with no account reports no coverage rather than failing", () => {
    const corpus = buildGithubEvidenceCorpus(
      buildSource({ login: null, repositories: [], languages: [] }),
    );

    expect(corpus.coverage.hasGithubAccount).toBe(false);
    expect(corpus.repositories).toHaveLength(0);
  });
});
