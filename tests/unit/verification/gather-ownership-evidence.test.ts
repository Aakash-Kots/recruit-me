import { describe, expect, test } from "vitest";
import { ClaimType } from "@/lib/enums/claims";
import { GithubCommitExclusionReason } from "@/lib/enums/github";
import { buildGithubEvidenceCorpus } from "@/lib/helpers/verification/build-github-evidence-corpus";
import { gatherOwnershipEvidence } from "@/lib/helpers/verification/gather-ownership-evidence";
import { resolveClaimEvidenceWindow } from "@/lib/helpers/verification/resolve-claim-evidence-window";
import type {
  GithubEvidenceCommitRow,
  GithubEvidenceRepositoryRow,
  GithubEvidenceSource,
  OwnershipEvidenceFacts,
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

function gather(source: Partial<GithubEvidenceSource>, subject = "gateway") {
  const claim: VerifiableClaim = {
    id: "claim-1",
    claimType: ClaimType.Ownership,
    statement: `Built and maintained ${subject}`,
    subject,
    normalizedSubject: subject.toLowerCase(),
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

  const selection = gatherOwnershipEvidence({
    claim,
    corpus,
    window: resolveClaimEvidenceWindow({ claim, gatheredAt: GATHERED_AT }),
    domainMatches: [],
  });

  return { selection, facts: selection.facts as OwnershipEvidenceFacts };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("gatherOwnershipEvidence", () => {
  // Both thresholds are inclusive, and a candidate sitting exactly on one is the
  // case that decides whether a borderline authorship claim reads as supported.
  test("the solo and majority share thresholds are inclusive", () => {
    const { facts } = gather({
      repositories: [
        buildRepository({
          id: "repo-solo",
          stargazerCount: 30,
          candidateCommitCount: 90,
          totalCommitCount: 100,
        }),
        buildRepository({
          id: "repo-majority",
          name: "gateway-worker",
          stargazerCount: 20,
          candidateCommitCount: 1,
          totalCommitCount: 2,
        }),
        buildRepository({
          id: "repo-minority",
          name: "gateway-edge",
          stargazerCount: 10,
          candidateCommitCount: 49,
          totalCommitCount: 100,
        }),
      ],
    });

    expect(facts.authorshipShares.map((entry) => entry.share)).toEqual([
      0.9, 0.5, 0.49,
    ]);
    expect(facts.soloAuthoredRepositoryCount).toBe(1);
    // The solo repository is also a majority one, so this counts two.
    expect(facts.majorityAuthoredRepositoryCount).toBe(2);
  });

  // A repository whose default-branch total never synced would otherwise divide
  // by zero and report an Infinity share, which reads as overwhelming ownership.
  test("a repository with no counted history yields a zero share, not a divide by zero", () => {
    const { facts } = gather({
      repositories: [
        buildRepository({ candidateCommitCount: 4, totalCommitCount: 0 }),
      ],
    });

    const [share] = facts.authorshipShares;
    expect(share?.share).toBe(0);
    expect(share?.isReliable).toBe(false);
    expect(facts.soloAuthoredRepositoryCount).toBe(0);
    expect(facts.majorityAuthoredRepositoryCount).toBe(0);
  });

  // Reported and discounted rather than suppressed: a suppressed share reads as
  // no authorship at all, which is a stronger statement than the data supports.
  test("a truncated history is still reported but never counted as authorship", () => {
    const { facts } = gather({
      repositories: [
        buildRepository({
          commitHistoryTruncated: true,
          candidateCommitCount: 100,
          totalCommitCount: 100,
        }),
      ],
    });

    expect(facts.authorshipShares).toEqual([
      {
        repositoryNumber: 1,
        candidateCommitCount: 100,
        totalCommitCount: 100,
        share: 1,
        isReliable: false,
      },
    ]);
    expect(facts.soloAuthoredRepositoryCount).toBe(0);
    expect(facts.majorityAuthoredRepositoryCount).toBe(0);
  });

  test("owning a repository is counted apart from contributing to one", () => {
    const { facts } = gather({
      repositories: [
        buildRepository({ id: "repo-own", stargazerCount: 12 }),
        buildRepository({
          id: "repo-upstream",
          ownerLogin: "acme",
          name: "gateway-proxy",
          stargazerCount: 400,
        }),
      ],
    });

    expect(facts.ownedRepositoryCount).toBe(1);
    expect(facts.contributedRepositoryCount).toBe(1);
    expect(facts.maxStargazerCount).toBe(400);
  });

  // The case with real human cost: nothing in the corpus names the thing, and
  // the facts must offer a model no positive conflict to read.
  test("a subject the corpus never names yields absence, not conflict", () => {
    const { facts, selection } = gather({
      repositories: [buildRepository({ id: "repo-other", name: "notes" })],
      commits: buildCommits("repo-other", ["2023-04-11"]),
    });

    expect(facts.matchedRepositoryNumbers).toEqual([]);
    expect(facts.ownedRepositoryCount).toBe(0);
    expect(facts.contributedRepositoryCount).toBe(0);
    expect(facts.commits.inRange).toBe(0);
    expect(facts.commits.beforeRange).toBe(0);
    expect(facts.commits.afterRange).toBe(0);
    expect(selection.repositories).toEqual([]);
  });

  test("only commits in matched repositories are summarized", () => {
    const { facts } = gather({
      repositories: [
        buildRepository(),
        buildRepository({ id: "repo-other", name: "notes" }),
      ],
      commits: [
        ...buildCommits("repo-gateway", ["2023-04-11", "2019-01-11"]),
        ...buildCommits("repo-other", ["2023-05-11", "2023-06-11"]),
      ],
    });

    expect(facts.matchedRepositoryNumbers).toEqual([1]);
    expect(facts.commits.inRange).toBe(1);
    expect(facts.commits.beforeRange).toBe(1);
  });

  test("discounted commits are counted separately from the ones a verdict may cite", () => {
    const { facts, selection } = gather({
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

    expect(facts.commits.inRange).toBe(1);
    expect(facts.commits.excludedInRange).toBe(1);
    expect(selection.commits).toHaveLength(1);
  });
});
