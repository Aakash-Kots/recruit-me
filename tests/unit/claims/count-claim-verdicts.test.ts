import { describe, expect, test } from "vitest";
import { ClaimType, ClaimVerdict } from "@/lib/enums/claims";
import { countClaimVerdicts } from "@/lib/helpers/claims/count-claim-verdicts";
import type { SearchTerminalVerdict } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildVerdict(id: string, verdict: ClaimVerdict): SearchTerminalVerdict {
  return {
    profileClaimId: id,
    claimType: ClaimType.Technology,
    statement: "Built a rate limiter in Go",
    subject: "Go",
    verdict,
    confidence: 0.9,
    rationale: "Seen in a public repository",
    adjudicatedAt: "2026-09-23T12:00:00Z",
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("countClaimVerdicts", () => {
  test("no verdicts counts zero for every verdict", () => {
    expect(countClaimVerdicts([])).toEqual({
      [ClaimVerdict.Corroborated]: 0,
      [ClaimVerdict.PartiallyCorroborated]: 0,
      [ClaimVerdict.Unsupported]: 0,
      [ClaimVerdict.Contradicted]: 0,
      [ClaimVerdict.NotVerifiable]: 0,
    });
  });

  test("counts each verdict", () => {
    const counts = countClaimVerdicts([
      buildVerdict("a", ClaimVerdict.Corroborated),
      buildVerdict("b", ClaimVerdict.Corroborated),
      buildVerdict("c", ClaimVerdict.Contradicted),
      buildVerdict("d", ClaimVerdict.Unsupported),
    ]);
    expect(counts[ClaimVerdict.Corroborated]).toBe(2);
    expect(counts[ClaimVerdict.Contradicted]).toBe(1);
    expect(counts[ClaimVerdict.Unsupported]).toBe(1);
    expect(counts[ClaimVerdict.PartiallyCorroborated]).toBe(0);
  });
});
