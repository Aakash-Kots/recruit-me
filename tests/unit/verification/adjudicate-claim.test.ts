import { beforeEach, describe, expect, test, vi } from "vitest";
import { GITHUB_COMMIT_SYNCED_REPOSITORY_LIMIT } from "@/lib/constants/github";
import { MODEL_CLAIM_ADJUDICATION_ESCALATION } from "@/lib/constants/models";
import { DecisionQuestionType } from "@/lib/enums/ai";
import { ClaimType, ClaimVerdict, ClaimVerdictSource } from "@/lib/enums/claims";
import type {
  ClaimEvidenceResult,
  GithubEvidenceCoverage,
} from "@/lib/types/claims";

const { createChoiceDecision, createStructuredCompletion } = vi.hoisted(() => ({
  createChoiceDecision: vi.fn(),
  createStructuredCompletion: vi.fn(),
}));

vi.mock("@/server/ai/decision-completion", () => ({ createChoiceDecision }));

vi.mock("@/server/ai/structured-completion", () => ({
  createStructuredCompletion,
}));

const { adjudicateClaim } = await import(
  "@/server/services/verification/adjudicate-claim"
);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const COVERAGE: GithubEvidenceCoverage = {
  hasGithubAccount: true,
  login: "octocat",
  lastSyncedAtIso: "2026-03-01T00:00:00.000Z",
  repositoryCount: 14,
  evidenceRepositoryCount: 11,
  privateRepositoryCount: 2,
  forkRepositoryCount: 1,
  archivedRepositoryCount: 0,
  commitSyncedRepositoryCount: 11,
  commitUnsyncedRepositoryCount: 0,
  commitTruncatedRepositoryCount: 0,
  repositoryListTruncated: false,
  syncedRepositoryLimit: GITHUB_COMMIT_SYNCED_REPOSITORY_LIMIT,
  perRepositoryCommitLimit: 1_000,
  includedCommitCount: 249,
  excludedCommitCount: 0,
  excludedBulkImportCommitCount: 0,
  excludedImplausibleCadenceCommitCount: 0,
  earliestCommitAtIso: null,
  latestCommitAtIso: null,
};

function buildResult(): ClaimEvidenceResult {
  return {
    claim: {
      id: "claim-1",
      claimType: ClaimType.Technology,
      statement: "Built payment services in Go",
      subject: "Go",
      normalizedSubject: "go",
      assertedFrom: null,
      assertedUntil: null,
      isCurrent: false,
    },
    evidence: {
      profileClaimId: "claim-1",
      statement: "Built payment services in Go",
      subject: "Go",
      normalizedSubject: "go",
      window: {
        fromIso: null,
        untilIso: null,
        isUnbounded: true,
        isOpenEnded: false,
        monthCount: null,
      },
      coverage: COVERAGE,
      repositories: [
        {
          number: 1,
          githubRepositoryId: "repo-1",
          nameWithOwner: "acme/gateway",
          description: null,
          topics: [],
          primaryLanguage: "Go",
          stargazerCount: 0,
          isOwnedByCandidate: true,
          isArchived: false,
          candidateCommitCount: 12,
          totalCommitCount: 12,
          isCommitHistorySynced: true,
          isCommitHistoryTruncated: false,
          commitsInRange: 12,
          commitsOutOfRange: 0,
        },
      ],
      commits: [],
      omittedRepositoryCount: 0,
      facts: {
        claimType: ClaimType.Technology,
        matchedLanguageNames: [],
        languageByteCount: 0,
        languageRepositoryCount: 0,
        primaryLanguageRepositoryCount: 0,
        textualMentionRepositoryNumbers: [],
        commits: {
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
        },
      },
      evidenceVersion: 1,
      gatheredAtIso: "2026-03-01T00:00:00.000Z",
    },
  };
}

function buildDecision(choice: ClaimVerdict, probability: number): unknown {
  return {
    answer: {
      type: DecisionQuestionType.Choice,
      choice,
      probabilities: { [choice]: probability },
      confidence: probability,
    },
    servingModel: "typesafe/jev-1.13",
    servingProvider: "TypeSafe",
    usage: {},
  };
}

function buildCompletion(verdict: ClaimVerdict): unknown {
  return {
    data: {
      verdict,
      confidence: 0.8,
      rationale: "Twelve in-window Go commits to acme/gateway.",
      citedRepositoryNumbers: [1],
      citedCommitNumbers: [],
    },
    servingModel: "deepseek/deepseek-v4-pro-0813",
    servingProvider: "DeepSeek",
    attemptCount: 1,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("adjudicateClaim", () => {
  beforeEach(() => {
    createChoiceDecision.mockReset();
    createStructuredCompletion.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  test("a confident settleable pick is final, and no language model is asked", async () => {
    createChoiceDecision.mockResolvedValue(
      buildDecision(ClaimVerdict.Unsupported, 0.96),
    );

    const verdict = await adjudicateClaim(buildResult());

    expect(verdict.verdictSource).toBe(ClaimVerdictSource.Classifier);
    expect(verdict.verdict).toBe(ClaimVerdict.Unsupported);
    expect(createStructuredCompletion).not.toHaveBeenCalled();
  });

  test("an unsure pick defers to the adjudicator", async () => {
    createChoiceDecision.mockResolvedValue(
      buildDecision(ClaimVerdict.Unsupported, 0.7),
    );
    createStructuredCompletion.mockResolvedValue(
      buildCompletion(ClaimVerdict.Corroborated),
    );

    const verdict = await adjudicateClaim(buildResult());

    expect(verdict.verdictSource).toBe(ClaimVerdictSource.Model);
    expect(verdict.verdict).toBe(ClaimVerdict.Corroborated);
  });

  test("a confident corroborated is never taken from the classifier", async () => {
    createChoiceDecision.mockResolvedValue(
      buildDecision(ClaimVerdict.Corroborated, 0.99),
    );
    createStructuredCompletion.mockResolvedValue(
      buildCompletion(ClaimVerdict.Corroborated),
    );

    const verdict = await adjudicateClaim(buildResult());

    expect(verdict.verdictSource).toBe(ClaimVerdictSource.Model);
    expect(verdict.citedRepositoryIds).toEqual(["repo-1"]);
  });

  test("a failed pre-screen costs the saving, never the verdict", async () => {
    createChoiceDecision.mockRejectedValue(new Error("529 overloaded"));
    createStructuredCompletion.mockResolvedValue(
      buildCompletion(ClaimVerdict.Corroborated),
    );

    const verdict = await adjudicateClaim(buildResult());

    expect(verdict.verdictSource).toBe(ClaimVerdictSource.Model);
    expect(createStructuredCompletion).toHaveBeenCalledOnce();
  });

  test("a deferred contradiction still escalates", async () => {
    createChoiceDecision.mockResolvedValue(
      buildDecision(ClaimVerdict.Contradicted, 0.99),
    );
    createStructuredCompletion.mockResolvedValue(
      buildCompletion(ClaimVerdict.Contradicted),
    );

    await adjudicateClaim(buildResult());

    expect(createStructuredCompletion).toHaveBeenCalledTimes(2);
    expect(createStructuredCompletion).toHaveBeenLastCalledWith(
      expect.objectContaining({ model: MODEL_CLAIM_ADJUDICATION_ESCALATION }),
    );
  });
});
