import { describe, expect, test } from "vitest";
import { GITHUB_COMMIT_SYNCED_REPOSITORY_LIMIT } from "@/lib/constants/github";
import { ClaimType } from "@/lib/enums/claims";
import { resolveAdjudicationCitations } from "@/lib/helpers/verification/resolve-adjudication-citations";
import type { ClaimEvidenceBundle } from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const EVIDENCE: ClaimEvidenceBundle = {
  profileClaimId: "claim-1",
  statement: "Built services in Go",
  subject: "Go",
  normalizedSubject: "go",
  window: {
    fromIso: null,
    untilIso: null,
    isUnbounded: true,
    isOpenEnded: false,
    monthCount: null,
  },
  coverage: {
    hasGithubAccount: true,
    login: "octocat",
    lastSyncedAtIso: null,
    repositoryCount: 2,
    evidenceRepositoryCount: 2,
    privateRepositoryCount: 0,
    forkRepositoryCount: 0,
    archivedRepositoryCount: 0,
    commitSyncedRepositoryCount: 2,
    commitUnsyncedRepositoryCount: 0,
    commitTruncatedRepositoryCount: 0,
    repositoryListTruncated: false,
    syncedRepositoryLimit: GITHUB_COMMIT_SYNCED_REPOSITORY_LIMIT,
    perRepositoryCommitLimit: 1_000,
    includedCommitCount: 1,
    excludedCommitCount: 0,
    excludedBulkImportCommitCount: 0,
    excludedImplausibleCadenceCommitCount: 0,
    earliestCommitAtIso: null,
    latestCommitAtIso: null,
  },
  repositories: [
    {
      number: 1,
      githubRepositoryId: "repo-a",
      nameWithOwner: "octocat/gateway",
      description: null,
      topics: [],
      primaryLanguage: "Go",
      stargazerCount: 0,
      isOwnedByCandidate: true,
      isArchived: false,
      candidateCommitCount: 10,
      totalCommitCount: 10,
      isCommitHistorySynced: true,
      isCommitHistoryTruncated: false,
      commitsInRange: 10,
      commitsOutOfRange: 0,
    },
    {
      number: 2,
      githubRepositoryId: "repo-b",
      nameWithOwner: "octocat/worker",
      description: null,
      topics: [],
      primaryLanguage: "Go",
      stargazerCount: 0,
      isOwnedByCandidate: true,
      isArchived: false,
      candidateCommitCount: 4,
      totalCommitCount: 4,
      isCommitHistorySynced: true,
      isCommitHistoryTruncated: false,
      commitsInRange: 4,
      commitsOutOfRange: 0,
    },
  ],
  commits: [
    {
      number: 1,
      githubCommitId: "commit-a",
      repositoryNumber: 1,
      authoredAtIso: "2023-04-11T00:00:00.000Z",
      isInRange: true,
      message: "Add idempotency keys",
    },
  ],
  omittedRepositoryCount: 0,
  facts: {
    claimType: ClaimType.Technology,
    matchedLanguageNames: ["Go"],
    languageByteCount: 1,
    languageRepositoryCount: 2,
    primaryLanguageRepositoryCount: 2,
    textualMentionRepositoryNumbers: [],
    commits: {
      inRange: 14,
      beforeRange: 0,
      afterRange: 0,
      excludedInRange: 0,
      excludedOutOfRange: 0,
      repositoryCountInRange: 2,
      firstAtIso: null,
      lastAtIso: null,
      firstInRangeAtIso: null,
      lastInRangeAtIso: null,
      activeMonthsInRange: 1,
    },
  },
  evidenceVersion: 1,
  gatheredAtIso: "2026-03-01T00:00:00.000Z",
};

function resolve(repositoryNumbers: number[], commitNumbers: number[] = []) {
  return resolveAdjudicationCitations({
    repositoryNumbers,
    commitNumbers,
    evidence: EVIDENCE,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveAdjudicationCitations", () => {
  test("numbers map onto the ids they were assigned to", () => {
    const citations = resolve([1, 2], [1]);

    expect(citations.repositoryIds).toEqual(["repo-a", "repo-b"]);
    expect(citations.commitIds).toEqual(["commit-a"]);
    expect(citations.droppedRefCount).toBe(0);
  });

  // Repository 1 and commit 1 are different rows. A model that confuses the two
  // must not silently end up citing the wrong one.
  test("the repository and commit namespaces do not cross", () => {
    const citations = resolve([1], [2]);

    expect(citations.repositoryIds).toEqual(["repo-a"]);
    expect(citations.commitIds).toEqual([]);
    expect(citations.droppedRefCount).toBe(1);
  });

  // The whole reason the model cites ordinals: a number outside the range is
  // detectable by set membership, where a well-formed wrong UUID would not be.
  test("a number the bundle never offered is dropped and counted", () => {
    const citations = resolve([1, 7, 99]);

    expect(citations.repositoryIds).toEqual(["repo-a"]);
    expect(citations.droppedRefCount).toBe(2);
  });

  test("zero and negative numbers resolve to nothing", () => {
    const citations = resolve([0, -1]);

    expect(citations.repositoryIds).toEqual([]);
    expect(citations.droppedRefCount).toBe(2);
  });

  test("a repeated citation collapses to one id", () => {
    const citations = resolve([1, 1, 1]);

    expect(citations.repositoryIds).toEqual(["repo-a"]);
    expect(citations.droppedRefCount).toBe(0);
  });

  // An unsupported verdict cites nothing, which has to resolve cleanly rather
  // than look like a failure.
  test("citing nothing resolves to nothing without counting a drop", () => {
    const citations = resolve([], []);

    expect(citations.repositoryIds).toEqual([]);
    expect(citations.commitIds).toEqual([]);
    expect(citations.droppedRefCount).toBe(0);
  });
});
