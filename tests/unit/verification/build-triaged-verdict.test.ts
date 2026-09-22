import { describe, expect, test } from "vitest";
import { GITHUB_COMMIT_SYNCED_REPOSITORY_LIMIT } from "@/lib/constants/github";
import { CLAIM_VERDICTS_REQUIRING_CITATION } from "@/lib/constants/verification";
import { ClaimType, ClaimVerdict, ClaimVerdictSource } from "@/lib/enums/claims";
import { buildTriagedVerdict } from "@/lib/helpers/verification/build-triaged-verdict";
import type {
  AdjudicatedVerdict,
  ClaimEvidenceResult,
  ClaimTriageSettleableVerdict,
  GithubEvidenceCoverage,
} from "@/lib/types/claims";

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

function buildResult(
  coverage: Partial<GithubEvidenceCoverage> = {},
): ClaimEvidenceResult {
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
      coverage: { ...COVERAGE, ...coverage },
      repositories: [],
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

function buildVerdict(
  verdict: ClaimTriageSettleableVerdict,
  coverage: Partial<GithubEvidenceCoverage> = {},
): AdjudicatedVerdict {
  return buildTriagedVerdict({
    source: buildResult(coverage),
    settlement: { verdict, probability: 0.94 },
    servingModel: "typesafe/jev-1.13",
    servingProvider: "TypeSafe",
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildTriagedVerdict", () => {
  test.each<ClaimTriageSettleableVerdict>([
    ClaimVerdict.Unsupported,
    ClaimVerdict.NotVerifiable,
  ])(
    "records %s as the classifier's, naming the model that served it",
    (settled) => {
      const verdict = buildVerdict(settled);

      expect(verdict.verdict).toBe(settled);
      expect(verdict.verdictSource).toBe(ClaimVerdictSource.Classifier);
      expect(verdict.modelId).toBe("typesafe/jev-1.13");
      expect(verdict.providerSlug).toBe("TypeSafe");
      expect(verdict.profileClaimId).toBe("claim-1");
    },
  );

  test("confidence is the settled pick's probability", () => {
    expect(buildVerdict(ClaimVerdict.Unsupported).confidence).toBe(0.94);
  });

  test.each<ClaimTriageSettleableVerdict>([
    ClaimVerdict.Unsupported,
    ClaimVerdict.NotVerifiable,
  ])(
    "%s cites nothing, and is a verdict that may cite nothing",
    (settled) => {
      const verdict = buildVerdict(settled);

      expect(verdict.citedRepositoryIds).toEqual([]);
      expect(verdict.citedCommitIds).toEqual([]);
      expect(CLAIM_VERDICTS_REQUIRING_CITATION).not.toContain(verdict.verdict);
    },
  );

  test("keeps the bundle the classifier was shown", () => {
    const source = buildResult();
    const verdict = buildTriagedVerdict({
      source,
      settlement: { verdict: ClaimVerdict.Unsupported, probability: 0.94 },
      servingModel: "typesafe/jev-1.13",
      servingProvider: null,
    });

    expect(verdict.evidenceSnapshot).toBe(source.evidence);
  });

  test("an unsupported rationale reports what was searched and that absence is no penalty", () => {
    const { rationale } = buildVerdict(ClaimVerdict.Unsupported, {
      commitUnsyncedRepositoryCount: 4,
    });

    expect(rationale).toContain("Go");
    expect(rationale).toContain("11 public, non-fork repositories");
    expect(rationale).toContain("4 of them had no commit history");
    expect(rationale).toContain(
      "Absence of public evidence is not evidence against the claim",
    );
  });

  // Reporting coverage here would imply the history was searched for something
  // no public history could ever show.
  test("a not_verifiable rationale says the claim was not judged, and reports no search", () => {
    const { rationale } = buildVerdict(ClaimVerdict.NotVerifiable);

    expect(rationale).toContain("Go");
    expect(rationale).toContain("not judged");
    expect(rationale).not.toContain("non-fork repositor");
  });
});
