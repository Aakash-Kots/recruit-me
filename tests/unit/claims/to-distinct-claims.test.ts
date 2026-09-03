import { describe, expect, test } from "vitest";
import { ClaimType, ClaimVerifiability } from "@/lib/enums/claims";
import type { ResolvedClaim } from "@/lib/types/claims";
import { toDistinctClaims } from "@/server/services/claims/helpers";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildClaim(overrides: Partial<ResolvedClaim> = {}): ResolvedClaim {
  return {
    contentHash: "hash-go",
    resumeExperienceId: "experience-1",
    claimType: ClaimType.Technology,
    verifiability: ClaimVerifiability.Verifiable,
    statement: "Wrote Go services",
    subject: "Go",
    normalizedSubject: "go",
    sourceQuote: "Wrote Go services",
    assertedFrom: null,
    assertedUntil: null,
    isCurrent: false,
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toDistinctClaims", () => {
  test("claims sharing a hash collapse onto the first", () => {
    const distinct = toDistinctClaims([
      buildClaim({ statement: "first" }),
      buildClaim({ statement: "second" }),
    ]);

    expect(distinct).toHaveLength(1);
    expect(distinct[0]?.statement).toBe("first");
  });

  test("two roles asserting the same subject collapse", () => {
    // Deliberate: the experience is outside the hash, so both claims would be
    // handed identical evidence and were paying for two completions.
    expect(
      toDistinctClaims([
        buildClaim({ resumeExperienceId: "experience-1" }),
        buildClaim({ resumeExperienceId: "experience-2" }),
      ]),
    ).toHaveLength(1);
  });

  test("distinct claims all survive, in input order", () => {
    expect(
      toDistinctClaims([
        buildClaim({ contentHash: "hash-rust" }),
        buildClaim({ contentHash: "hash-go" }),
        buildClaim({ contentHash: "hash-rust" }),
      ]).map((claim) => claim.contentHash),
    ).toEqual(["hash-rust", "hash-go"]);
  });
});
