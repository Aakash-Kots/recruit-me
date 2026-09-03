import { describe, expect, test } from "vitest";
import { ClaimType } from "@/lib/enums/claims";
import { GithubCommitExclusionReason } from "@/lib/enums/github";
import { buildGithubEvidenceCorpus } from "@/lib/helpers/verification/build-github-evidence-corpus";
import { gatherRoleSeniorityEvidence } from "@/lib/helpers/verification/gather-role-seniority-evidence";
import { resolveClaimEvidenceWindow } from "@/lib/helpers/verification/resolve-claim-evidence-window";
import type {
  GithubEvidenceCommitRow,
  GithubEvidenceRepositoryRow,
  GithubEvidenceSource,
  RoleSeniorityEvidenceFacts,
  VerifiableClaim,
} from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const GATHERED_AT = new Date("2026-03-01T00:00:00.000Z");

function buildRepository(
  overrides: Partial<GithubEvidenceRepositoryRow> = {},
): GithubEvidenceRepositoryRow {
  return {
    id: "repo-gateway",
    ownerLogin: "octocat",
    name: "gateway",
    description: null,
    topics: [],
    isFork: false,
    isPrivate: false,
    isArchived: false,
    stargazerCount: 0,
    primaryLanguage: "Go",
    commitsSyncedThroughAt: new Date("2026-01-01T00:00:00.000Z"),
    commitHistoryTruncated: false,
    totalCommitCount: 100,
    candidateCommitCount: 100,
    ...overrides,
  };
}

function buildCommits(
  repositoryId: string,
  isoDates: string[],
): GithubEvidenceCommitRow[] {
  return isoDates.map((iso, index) => ({
    id: `${repositoryId}-${index}`,
    githubRepositoryId: repositoryId,
    authoredAt: new Date(iso),
    exclusionReason: null,
  }));
}

/** Spread `count` commits across one UTC month, so a month's tally is exact. */
function buildMonth(
  repositoryId: string,
  monthKey: string,
  count: number,
): GithubEvidenceCommitRow[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `${repositoryId}-${monthKey}-${index}`,
    githubRepositoryId: repositoryId,
    authoredAt: new Date(`${monthKey}-05T12:00:00.000Z`),
    exclusionReason: null,
  }));
}

function gather(source: Partial<GithubEvidenceSource>) {
  const claim: VerifiableClaim = {
    id: "claim-1",
    claimType: ClaimType.RoleSeniority,
    statement: "Senior Backend Engineer",
    subject: "Senior Backend Engineer",
    normalizedSubject: "seniorbackendengineer",
    assertedFrom: new Date("2022-01-01T00:00:00.000Z"),
    assertedUntil: new Date("2024-03-01T00:00:00.000Z"),
    isCurrent: false,
  };

  const corpus = buildGithubEvidenceCorpus({
    hasSyncedAccount: true,
    login: "octocat",
    lastSyncedAt: new Date("2026-01-01T00:00:00.000Z"),
    repositoryListTruncated: false,
    repositories: [],
    languages: [],
    commits: [],
    ...source,
  });

  const selection = gatherRoleSeniorityEvidence({
    claim,
    corpus,
    window: resolveClaimEvidenceWindow({ claim, gatheredAt: GATHERED_AT }),
    domainMatches: [],
  });

  return { selection, facts: selection.facts as RoleSeniorityEvidenceFacts };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("gatherRoleSeniorityEvidence", () => {
  // A month boundary that moved with the reader's timezone would report
  // different consistency to different people from identical history.
  test("months are bucketed in UTC, most recent first", () => {
    const { facts } = gather({
      repositories: [buildRepository()],
      commits: buildCommits("repo-gateway", [
        "2023-04-30T23:30:00.000Z",
        "2023-05-01T00:30:00.000Z",
        "2023-05-19T06:00:00.000Z",
      ]),
    });

    expect(facts.monthlyActivity).toEqual([
      { monthKey: "2023-05", commitCount: 2, repositoryCount: 1 },
      { monthKey: "2023-04", commitCount: 1, repositoryCount: 1 },
    ]);
  });

  test("an odd number of active months takes the middle month's count", () => {
    const { facts } = gather({
      repositories: [buildRepository()],
      commits: [
        ...buildMonth("repo-gateway", "2023-01", 1),
        ...buildMonth("repo-gateway", "2023-02", 5),
        ...buildMonth("repo-gateway", "2023-03", 9),
      ],
    });

    expect(facts.medianCommitsPerActiveMonth).toBe(5);
  });

  test("an even number of active months averages the two middle counts", () => {
    const { facts } = gather({
      repositories: [buildRepository()],
      commits: [
        ...buildMonth("repo-gateway", "2023-01", 1),
        ...buildMonth("repo-gateway", "2023-02", 3),
        ...buildMonth("repo-gateway", "2023-03", 5),
        ...buildMonth("repo-gateway", "2023-04", 11),
      ],
    });

    expect(facts.medianCommitsPerActiveMonth).toBe(4);
  });

  // One dense month is what the median exists to survive, and a candidate with
  // no in-range history must read as zero rather than crash the gather.
  test("no in-range activity yields a zero median rather than a division", () => {
    const { facts } = gather({
      repositories: [buildRepository()],
      commits: buildCommits("repo-gateway", ["2019-01-11", "2019-06-11"]),
    });

    expect(facts.monthlyActivity).toEqual([]);
    expect(facts.medianCommitsPerActiveMonth).toBe(0);
    expect(facts.ownedRepositoryCountInRange).toBe(0);
    expect(facts.commits.beforeRange).toBe(2);
  });

  // Commits the anti-gaming rules already discounted must not be laundered back
  // into the consistency signal by way of the monthly buckets.
  test("discounted commits are counted but never bucketed as activity", () => {
    const { facts } = gather({
      repositories: [buildRepository()],
      commits: [
        ...buildCommits("repo-gateway", ["2023-04-11"]),
        {
          id: "repo-gateway-bulk",
          githubRepositoryId: "repo-gateway",
          authoredAt: new Date("2023-05-11"),
          exclusionReason: GithubCommitExclusionReason.BulkImport,
        },
      ],
    });

    expect(facts.monthlyActivity).toEqual([
      { monthKey: "2023-04", commitCount: 1, repositoryCount: 1 },
    ]);
    expect(facts.commits.excludedInRange).toBe(1);
  });

  // Work in repositories the candidate does not own is what separates a
  // contributor on a team from someone with only personal projects.
  test("external repositories are reported apart from owned ones", () => {
    const { facts } = gather({
      repositories: [
        buildRepository(),
        buildRepository({
          id: "repo-upstream",
          ownerLogin: "acme",
          name: "kernel",
          primaryLanguage: "Rust",
        }),
      ],
      commits: [
        ...buildCommits("repo-gateway", ["2023-04-11"]),
        ...buildCommits("repo-upstream", ["2023-05-11"]),
      ],
    });

    expect(facts.ownedRepositoryCountInRange).toBe(1);
    expect(facts.externalRepositoryCountInRange).toBe(1);
    expect(facts.externalOwnerLogins).toEqual(["acme"]);
    expect(facts.distinctLanguagesInRange).toEqual(["go", "rust"]);
  });

  test("a repository touched only outside the period is not counted as in range", () => {
    const { facts } = gather({
      repositories: [
        buildRepository(),
        buildRepository({ id: "repo-old", name: "archive" }),
      ],
      commits: [
        ...buildCommits("repo-gateway", ["2023-04-11"]),
        ...buildCommits("repo-old", ["2019-01-11"]),
      ],
    });

    expect(facts.ownedRepositoryCountInRange).toBe(1);
    expect(facts.commits.afterRange).toBe(0);
    expect(facts.commits.beforeRange).toBe(1);
  });
});
