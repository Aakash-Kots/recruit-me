import { describe, expect, test } from "vitest";
import { GITHUB_COMMIT_SYNCED_REPOSITORY_LIMIT } from "@/lib/constants/github";
import { DecisionQuestionType, MessageRole } from "@/lib/enums/ai";
import { ClaimType, ClaimVerdict } from "@/lib/enums/claims";
import {
  buildClaimAdjudicationMessages,
  buildClaimTriageRequest,
} from "@/lib/helpers/verification/build-claim-adjudication-messages";
import type {
  ClaimEvidenceBundle,
  ClaimEvidenceCommitCounts,
  GithubEvidenceCoverage,
  VerifiableClaim,
} from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const EMPTY_COUNTS: ClaimEvidenceCommitCounts = {
  inRange: 0,
  beforeRange: 0,
  afterRange: 0,
  excludedInRange: 0,
  excludedOutOfRange: 0,
  repositoryCountInRange: 0,
  firstAtIso: null,
  lastAtIso: null,
  firstInRangeAtIso: null,
  lastInRangeAtIso: null,
  activeMonthsInRange: 0,
};

const EMPTY_COVERAGE: GithubEvidenceCoverage = {
  hasGithubAccount: true,
  login: "octocat",
  lastSyncedAtIso: "2026-01-01T00:00:00.000Z",
  repositoryCount: 0,
  evidenceRepositoryCount: 0,
  privateRepositoryCount: 0,
  forkRepositoryCount: 0,
  archivedRepositoryCount: 0,
  commitSyncedRepositoryCount: 0,
  commitUnsyncedRepositoryCount: 0,
  commitTruncatedRepositoryCount: 0,
  repositoryListTruncated: false,
  syncedRepositoryLimit: GITHUB_COMMIT_SYNCED_REPOSITORY_LIMIT,
  perRepositoryCommitLimit: 1_000,
  includedCommitCount: 0,
  excludedCommitCount: 0,
  excludedBulkImportCommitCount: 0,
  excludedImplausibleCadenceCommitCount: 0,
  earliestCommitAtIso: null,
  latestCommitAtIso: null,
};

function buildClaim(overrides: Partial<VerifiableClaim> = {}): VerifiableClaim {
  return {
    id: "claim-1",
    claimType: ClaimType.Technology,
    statement: "Rebuilt the payments pipeline in Go",
    subject: "Go",
    normalizedSubject: "go",
    assertedFrom: new Date("2022-01-01T00:00:00.000Z"),
    assertedUntil: new Date("2024-03-01T00:00:00.000Z"),
    isCurrent: false,
    ...overrides,
  };
}

function buildBundle(
  overrides: Partial<ClaimEvidenceBundle> = {},
): ClaimEvidenceBundle {
  return {
    profileClaimId: "claim-1",
    statement: "Rebuilt the payments pipeline in Go",
    subject: "Go",
    normalizedSubject: "go",
    window: {
      fromIso: "2022-01-01T00:00:00.000Z",
      untilIso: "2024-03-01T00:00:00.000Z",
      isUnbounded: false,
      isOpenEnded: false,
      monthCount: 26,
    },
    coverage: EMPTY_COVERAGE,
    repositories: [
      {
        number: 1,
        githubRepositoryId: "repo-1",
        nameWithOwner: "acme/gateway",
        description: "Payments gateway",
        topics: ["payments"],
        primaryLanguage: "Go",
        stargazerCount: 208,
        isOwnedByCandidate: false,
        isArchived: false,
        candidateCommitCount: 214,
        totalCommitCount: 900,
        isCommitHistorySynced: true,
        isCommitHistoryTruncated: false,
        commitsInRange: 198,
        commitsOutOfRange: 16,
      },
    ],
    commits: [
      {
        number: 1,
        githubCommitId: "commit-1",
        repositoryNumber: 1,
        authoredAtIso: "2023-04-11T00:00:00.000Z",
        isInRange: true,
        message: "Add idempotency keys to settlement retries",
      },
    ],
    omittedRepositoryCount: 0,
    facts: {
      claimType: ClaimType.Technology,
      matchedLanguageNames: ["Go"],
      languageByteCount: 1_840_221,
      languageRepositoryCount: 7,
      primaryLanguageRepositoryCount: 3,
      textualMentionRepositoryNumbers: [],
      commits: { ...EMPTY_COUNTS, inRange: 412, beforeRange: 1_205 },
    },
    evidenceVersion: 1,
    gatheredAtIso: "2026-03-01T00:00:00.000Z",
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildClaimAdjudicationMessages", () => {
  test("the rubric leads and the claim follows", () => {
    const [system, user] = buildClaimAdjudicationMessages({
      claim: buildClaim(),
      evidence: buildBundle(),
    });

    expect(system?.role).toBe(MessageRole.System);
    expect(user?.role).toBe(MessageRole.User);
  });

  // The single highest-value assertion in this PR. The rubric is re-sent on
  // every one of ~20 adjudications per candidate, and a provider only serves it
  // from cache while the prefix is byte-identical. One interpolated candidate
  // name in the system turn would roughly double ingestion input cost with no
  // other symptom.
  test("the rubric is byte-identical across different claims and bundles", () => {
    const [first] = buildClaimAdjudicationMessages({
      claim: buildClaim(),
      evidence: buildBundle(),
    });
    const [second] = buildClaimAdjudicationMessages({
      claim: buildClaim({
        id: "claim-2",
        claimType: ClaimType.Ownership,
        subject: "rate-limiting library",
        statement: "Open-sourced our rate-limiting library",
      }),
      evidence: buildBundle({
        profileClaimId: "claim-2",
        repositories: [],
        commits: [],
        facts: {
          claimType: ClaimType.Ownership,
          matchedRepositoryNumbers: [],
          ownedRepositoryCount: 0,
          contributedRepositoryCount: 0,
          maxStargazerCount: 0,
          soloAuthoredRepositoryCount: 0,
          majorityAuthoredRepositoryCount: 0,
          authorshipShares: [],
          commits: EMPTY_COUNTS,
        },
      }),
    });

    expect(first?.content).toBe(second?.content);
  });

  test("no candidate data reaches the system turn", () => {
    const [system] = buildClaimAdjudicationMessages({
      claim: buildClaim(),
      evidence: buildBundle(),
    });

    expect(system?.content).not.toContain("octocat");
    expect(system?.content).not.toContain("acme/gateway");
  });

  // A drift check against the pgEnum: a verdict the rubric never names is one
  // the model will never emit, however valid the column considers it.
  test("every verdict the column accepts is named in the rubric", () => {
    const [system] = buildClaimAdjudicationMessages({
      claim: buildClaim(),
      evidence: buildBundle(),
    });
    const missing = Object.values(ClaimVerdict).filter(
      (verdict) => !String(system?.content).includes(verdict),
    );

    expect(missing).toEqual([]);
  });

  test("repositories and commits are tagged with the numbers a verdict cites", () => {
    const [, user] = buildClaimAdjudicationMessages({
      claim: buildClaim(),
      evidence: buildBundle(),
    });

    expect(user?.content).toContain('<repository number="1"');
    expect(user?.content).toContain('<commit number="1" repository="1"');
  });

  // Absence has to be explicit. A missing line is ambiguous where a zero is a
  // measurement, and that difference is what separates unsupported from
  // contradicted.
  test("a bundle with no evidence still renders explicit zero counts", () => {
    const [, user] = buildClaimAdjudicationMessages({
      claim: buildClaim(),
      evidence: buildBundle({
        repositories: [],
        commits: [],
        facts: {
          claimType: ClaimType.Technology,
          matchedLanguageNames: [],
          languageByteCount: 0,
          languageRepositoryCount: 0,
          primaryLanguageRepositoryCount: 0,
          textualMentionRepositoryNumbers: [],
          commits: EMPTY_COUNTS,
        },
      }),
    });

    expect(user?.content).toContain("Authored commits inside the period: 0");
    expect(user?.content).toContain("Authored commits before the period: 0");
    expect(user?.content).toContain("Repositories measured in this language: 0");
  });

  // Capped data is indistinguishable from absent data unless the bundle says
  // so, and an unreported cap is how a real absence gets read as a conflict.
  test("truncation is reported whether or not it happened", () => {
    const [, user] = buildClaimAdjudicationMessages({
      claim: buildClaim(),
      evidence: buildBundle({
        coverage: {
          ...EMPTY_COVERAGE,
          commitUnsyncedRepositoryCount: 12,
          commitTruncatedRepositoryCount: 2,
          repositoryListTruncated: true,
        },
      }),
    });

    expect(user?.content).toContain("never fetched");
    expect(user?.content).toContain("Repository listing itself truncated: yes");
  });

  // An undated claim must not acquire an invented period: that is precisely how
  // a false contradicted gets manufactured.
  test("an unbounded period says so rather than showing invented dates", () => {
    const [, user] = buildClaimAdjudicationMessages({
      claim: buildClaim({ assertedFrom: null, assertedUntil: null }),
      evidence: buildBundle({
        window: {
          fromIso: null,
          untilIso: null,
          isUnbounded: true,
          isOpenEnded: false,
          monthCount: null,
        },
      }),
    });

    expect(user?.content).toContain("Period asserted: not stated");
  });
});

describe("buildClaimTriageRequest", () => {
  // The pre-screen settles the same claim the adjudicator would have judged, so
  // it must see the same bundle, not a summary that could disagree with it.
  test("the state is exactly the adjudicator's user turn", () => {
    const source = { claim: buildClaim(), evidence: buildBundle() };
    const [, user] = buildClaimAdjudicationMessages(source);

    expect(buildClaimTriageRequest(source).state).toBe(user?.content);
  });

  test("offers every verdict as an option, described as the rubric describes it", () => {
    const source = { claim: buildClaim(), evidence: buildBundle() };
    const [system] = buildClaimAdjudicationMessages(source);
    const { question } = buildClaimTriageRequest(source);

    expect(question.type).toBe(DecisionQuestionType.Choice);
    expect(Object.keys(question.criteria).toSorted()).toEqual(
      Object.values(ClaimVerdict).toSorted(),
    );
    for (const [verdict, description] of Object.entries(question.criteria)) {
      expect(system?.content).toContain(`- ${verdict} — ${description}`);
    }
  });

  // Output rules ask for citations and prose a decision model cannot produce.
  test("carries the judgement rules but not the output-format rules", () => {
    const { question } = buildClaimTriageRequest({
      claim: buildClaim(),
      evidence: buildBundle(),
    });
    const instructions = JSON.stringify(question.instructions);

    expect(instructions).toContain("contradicted requires positive conflicting evidence");
    expect(instructions).not.toContain("citedRepositoryNumbers");
  });

  test("no candidate data reaches the question, only the state", () => {
    const { question } = buildClaimTriageRequest({
      claim: buildClaim({ statement: "Built Kafka consumers at Initech" }),
      evidence: buildBundle(),
    });

    expect(JSON.stringify(question)).not.toContain("Initech");
    expect(JSON.stringify(question)).not.toContain("acme/gateway");
  });
});
