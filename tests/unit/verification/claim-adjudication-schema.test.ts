import { describe, expect, test } from "vitest";
import { z } from "zod/v4";
import { ClaimVerdict } from "@/lib/enums/claims";
import { claimAdjudicationSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildAdjudication(overrides: Record<string, unknown> = {}) {
  return {
    verdict: ClaimVerdict.Corroborated,
    confidence: 0.9,
    rationale: "412 authored Go commits across 7 repositories inside the period.",
    citedRepositoryNumbers: [1, 3],
    citedCommitNumbers: [2],
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("claimAdjudicationSchema", () => {
  test("a well-formed adjudication is accepted", () => {
    expect(claimAdjudicationSchema.safeParse(buildAdjudication()).success).toBe(
      true,
    );
  });

  test("a verdict outside the enum is rejected", () => {
    const result = claimAdjudicationSchema.safeParse(
      buildAdjudication({ verdict: "probably_true" }),
    );

    expect(result.success).toBe(false);
  });

  // These two encode the fairness rule at the schema level. A verdict that
  // rests on positive evidence has to show it, and `unsupported` by definition
  // has nothing to show — demanding a citation there would make the model
  // attach an irrelevant repository to justify silence.
  test("a corroborated verdict citing nothing is rejected", () => {
    const result = claimAdjudicationSchema.safeParse(
      buildAdjudication({ citedRepositoryNumbers: [], citedCommitNumbers: [] }),
    );

    expect(result.success).toBe(false);
  });

  test("an unsupported verdict citing nothing is accepted", () => {
    const result = claimAdjudicationSchema.safeParse(
      buildAdjudication({
        verdict: ClaimVerdict.Unsupported,
        citedRepositoryNumbers: [],
        citedCommitNumbers: [],
      }),
    );

    expect(result.success).toBe(true);
  });

  test("a contradicted verdict must still cite the conflicting evidence", () => {
    const result = claimAdjudicationSchema.safeParse(
      buildAdjudication({
        verdict: ClaimVerdict.Contradicted,
        citedRepositoryNumbers: [],
        citedCommitNumbers: [],
      }),
    );

    expect(result.success).toBe(false);
  });

  test("a citation on either side alone satisfies the requirement", () => {
    const result = claimAdjudicationSchema.safeParse(
      buildAdjudication({ citedRepositoryNumbers: [], citedCommitNumbers: [4] }),
    );

    expect(result.success).toBe(true);
  });

  // The refinement is not representable in JSON Schema, so this asserts it is
  // dropped rather than throwing — the request body still has to be built.
  test("the schema still converts to a strict JSON schema object", () => {
    const json = z.toJSONSchema(claimAdjudicationSchema, { io: "output" });

    expect(json.type).toBe("object");
  });

  test("every stored verdict value is accepted", () => {
    const rejected = Object.values(ClaimVerdict).filter(
      (verdict) =>
        !claimAdjudicationSchema.safeParse(buildAdjudication({ verdict }))
          .success,
    );

    expect(rejected).toEqual([]);
  });
});
