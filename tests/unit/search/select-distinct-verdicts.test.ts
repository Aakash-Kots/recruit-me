import { describe, expect, test } from "vitest";
import { ClaimType, ClaimVerdict } from "@/lib/enums/claims";
import { selectDistinctVerdicts } from "@/lib/helpers/search/select-distinct-verdicts";
import type { SearchTerminalVerdict } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildVerdict(
  profileClaimId: string,
  subject: string,
  verdict: ClaimVerdict,
): SearchTerminalVerdict {
  return {
    profileClaimId,
    claimType: ClaimType.Technology,
    statement: `Used ${subject}`,
    subject,
    verdict,
    confidence: 0.8,
    rationale: "Commits in a public repository",
    adjudicatedAt: "2026-08-01T00:00:00.000Z",
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("selectDistinctVerdicts", () => {
  test("keeps the first of a repeated subject and verdict, ignoring case", () => {
    const distinct = selectDistinctVerdicts([
      buildVerdict("a", "Go", ClaimVerdict.Corroborated),
      buildVerdict("b", "go", ClaimVerdict.Corroborated),
    ]);

    expect(distinct.map((verdict) => verdict.profileClaimId)).toEqual(["a"]);
  });

  test("keeps the same subject when its verdict differs", () => {
    const distinct = selectDistinctVerdicts([
      buildVerdict("a", "go", ClaimVerdict.Corroborated),
      buildVerdict("b", "go", ClaimVerdict.Unsupported),
    ]);

    expect(distinct).toHaveLength(2);
  });

  test("preserves the ranked order", () => {
    const distinct = selectDistinctVerdicts([
      buildVerdict("a", "rust", ClaimVerdict.Unsupported),
      buildVerdict("b", "go", ClaimVerdict.Corroborated),
      buildVerdict("c", "rust", ClaimVerdict.Unsupported),
      buildVerdict("d", "kafka", ClaimVerdict.Contradicted),
    ]);

    expect(distinct.map((verdict) => verdict.profileClaimId)).toEqual([
      "a",
      "b",
      "d",
    ]);
  });
});
