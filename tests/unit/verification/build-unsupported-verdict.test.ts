import { describe, expect, test } from "vitest";
import { GITHUB_COMMIT_SYNCED_REPOSITORY_LIMIT } from "@/lib/constants/github";
import {
  CLAIM_RULE_VERDICT_CONFIDENCE,
  CLAIM_VERDICTS_REQUIRING_CITATION,
} from "@/lib/constants/verification";
import { ClaimType, ClaimVerdict, ClaimVerdictSource } from "@/lib/enums/claims";
import { buildUnsupportedVerdict } from "@/lib/helpers/verification/build-unsupported-verdict";
import type {
  ClaimEvidenceResult,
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

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildUnsupportedVerdict", () => {
  test("settles the claim as unsupported without naming a model", () => {
    const verdict = buildUnsupportedVerdict(buildResult());

    expect(verdict.verdict).toBe(ClaimVerdict.Unsupported);
    expect(verdict.verdictSource).toBe(ClaimVerdictSource.Rule);
    expect(verdict.modelId).toBeNull();
    expect(verdict.providerSlug).toBeNull();
    expect(verdict.confidence).toBe(CLAIM_RULE_VERDICT_CONFIDENCE);
  });

  test("cites nothing, which is what makes the verdict storable at all", () => {
    const verdict = buildUnsupportedVerdict(buildResult());

    expect(verdict.citedRepositoryIds).toEqual([]);
    expect(verdict.citedCommitIds).toEqual([]);
    // The invariant the whole skip rests on: every other verdict needs a
    // citation, and an empty bundle can never supply one.
    expect(CLAIM_VERDICTS_REQUIRING_CITATION).not.toContain(verdict.verdict);
  });

  test("keeps the empty bundle as the record that we actually looked", () => {
    const result = buildResult();
    const verdict = buildUnsupportedVerdict(result);

    expect(verdict.evidenceSnapshot).toBe(result.evidence);
    expect(verdict.profileClaimId).toBe("claim-1");
  });

  test("rationale names the subject and what was searched", () => {
    const verdict = buildUnsupportedVerdict(buildResult());

    expect(verdict.rationale).toContain("Go");
    expect(verdict.rationale).toContain("11 public, non-fork repositories");
    expect(verdict.rationale).toContain("249 authored commits");
    expect(verdict.rationale).toContain(
      "Absence of public evidence is not evidence against the claim",
    );
  });

  test("full coverage claims no gap", () => {
    const verdict = buildUnsupportedVerdict(buildResult());

    expect(verdict.rationale).not.toContain("Coverage is incomplete");
  });

  test("unfetched history reads as unknown rather than as absent", () => {
    const verdict = buildUnsupportedVerdict(
      buildResult({ commitUnsyncedRepositoryCount: 4 }),
    );

    expect(verdict.rationale).toContain("Coverage is incomplete");
    expect(verdict.rationale).toContain("4 of them had no commit history");
  });

  test("a truncated repository listing is reported too", () => {
    const verdict = buildUnsupportedVerdict(
      buildResult({ repositoryListTruncated: true }),
    );

    expect(verdict.rationale).toContain("repository listing itself");
  });

  test("both gaps are reported together", () => {
    const verdict = buildUnsupportedVerdict(
      buildResult({
        commitUnsyncedRepositoryCount: 2,
        repositoryListTruncated: true,
      }),
    );

    expect(verdict.rationale).toContain("2 of them had no commit history");
    expect(verdict.rationale).toContain("repository listing itself");
  });

  test("a single searched repository is not pluralized", () => {
    const verdict = buildUnsupportedVerdict(
      buildResult({ evidenceRepositoryCount: 1 }),
    );

    expect(verdict.rationale).toContain("1 public, non-fork repository was");
  });
});
