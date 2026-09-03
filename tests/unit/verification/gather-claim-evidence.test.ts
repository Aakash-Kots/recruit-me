import { describe, expect, test } from "vitest";
import { CLAIM_EVIDENCE_VERSION } from "@/lib/constants/verification";
import { ClaimType } from "@/lib/enums/claims";
import { ClaimNotVerifiableError } from "@/lib/errors/claims";
import { buildGithubEvidenceCorpus } from "@/lib/helpers/verification/build-github-evidence-corpus";
import { gatherClaimEvidence } from "@/lib/helpers/verification/gather-claim-evidence";
import type {
  GithubEvidenceCorpus,
  VerifiableClaim,
} from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const GATHERED_AT = new Date("2026-03-01T00:00:00.000Z");

// The claim types the router has a gatherer for. Listed rather than derived, so
// a new evidence-bearing type is a failing test as well as a compile error.
const GATHERED_CLAIM_TYPES = [
  ClaimType.Technology,
  ClaimType.Ownership,
  ClaimType.Domain,
  ClaimType.RoleSeniority,
];

const UNGATHERED_CLAIM_TYPES = [ClaimType.Scale, ClaimType.Outcome];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildCorpus(): GithubEvidenceCorpus {
  return buildGithubEvidenceCorpus({
    hasSyncedAccount: true,
    login: "octocat",
    lastSyncedAt: new Date("2026-01-01T00:00:00.000Z"),
    repositoryListTruncated: false,
    repositories: [
      {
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
      },
    ],
    languages: [
      { githubRepositoryId: "repo-gateway", language: "Go", byteCount: 500_000 },
    ],
    commits: [
      {
        id: "commit-1",
        githubRepositoryId: "repo-gateway",
        authoredAt: new Date("2023-04-11T00:00:00.000Z"),
        exclusionReason: null,
      },
    ],
  });
}

function buildClaim(claimType: ClaimType): VerifiableClaim {
  return {
    id: `claim-${claimType}`,
    claimType,
    statement: "Built the gateway in Go",
    subject: "Go",
    normalizedSubject: "go",
    assertedFrom: new Date("2022-01-01T00:00:00.000Z"),
    assertedUntil: new Date("2024-03-01T00:00:00.000Z"),
    isCurrent: false,
  };
}

function gather(claimType: ClaimType) {
  return gatherClaimEvidence({
    claim: buildClaim(claimType),
    corpus: buildCorpus(),
    domainMatches: [],
    gatheredAt: GATHERED_AT,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("gatherClaimEvidence", () => {
  test.each(GATHERED_CLAIM_TYPES)("%s reaches its own gatherer", (claimType) => {
    expect(gather(claimType).facts.claimType).toBe(claimType);
  });

  // Scale and outcome are unverifiable against a commit history, and saying so
  // is the honest answer. Silently gathering nothing would read as absence.
  test.each(UNGATHERED_CLAIM_TYPES)("%s is refused outright", (claimType) => {
    expect(() => gather(claimType)).toThrow(ClaimNotVerifiableError);
  });

  // The switch carries no default branch, so this is what catches a claim type
  // that stops being checked without anyone noticing.
  test("every claim type is either gathered or refused", () => {
    for (const claimType of Object.values(ClaimType)) {
      try {
        expect(gather(claimType).facts.claimType).toBe(claimType);
      } catch (error) {
        expect(error).toBeInstanceOf(ClaimNotVerifiableError);
      }
    }
  });

  test("the bundle carries the claim's identity and the evidence version", () => {
    const bundle = gather(ClaimType.Technology);

    expect(bundle.profileClaimId).toBe(`claim-${ClaimType.Technology}`);
    expect(bundle.subject).toBe("Go");
    expect(bundle.normalizedSubject).toBe("go");
    expect(bundle.evidenceVersion).toBe(CLAIM_EVIDENCE_VERSION);
    expect(bundle.gatheredAtIso).toBe(GATHERED_AT.toISOString());
    expect(bundle.coverage.evidenceRepositoryCount).toBe(1);
  });

  test("an ongoing claim's window runs to the moment it was gathered", () => {
    const bundle = gatherClaimEvidence({
      claim: {
        ...buildClaim(ClaimType.Technology),
        assertedUntil: null,
        isCurrent: true,
      },
      corpus: buildCorpus(),
      domainMatches: [],
      gatheredAt: GATHERED_AT,
    });

    expect(bundle.window.untilIso).toBe(GATHERED_AT.toISOString());
    expect(bundle.window.isOpenEnded).toBe(true);
    expect(bundle.window.isUnbounded).toBe(false);
  });
});
