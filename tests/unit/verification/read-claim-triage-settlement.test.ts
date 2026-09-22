import { describe, expect, test } from "vitest";
import { CLAIM_TRIAGE_SETTLE_MIN_PROBABILITY } from "@/lib/constants/verification";
import { DecisionQuestionType } from "@/lib/enums/ai";
import { ClaimVerdict } from "@/lib/enums/claims";
import { readClaimTriageSettlement } from "@/lib/helpers/verification/read-claim-triage-settlement";
import type { DecisionChoiceAnswer } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildAnswer(
  choice: string,
  probability: number,
  confidence = 0.8,
): DecisionChoiceAnswer {
  return {
    type: DecisionQuestionType.Choice,
    choice,
    probabilities: { [choice]: probability, other: 1 - probability },
    confidence,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readClaimTriageSettlement", () => {
  test("settles a confident unsupported", () => {
    expect(
      readClaimTriageSettlement(buildAnswer(ClaimVerdict.Unsupported, 0.97)),
    ).toEqual({ verdict: ClaimVerdict.Unsupported, probability: 0.97 });
  });

  test("settles a confident not_verifiable", () => {
    expect(
      readClaimTriageSettlement(buildAnswer(ClaimVerdict.NotVerifiable, 0.95)),
    ).toEqual({ verdict: ClaimVerdict.NotVerifiable, probability: 0.95 });
  });

  test("settles at exactly the threshold", () => {
    expect(
      readClaimTriageSettlement(
        buildAnswer(ClaimVerdict.Unsupported, CLAIM_TRIAGE_SETTLE_MIN_PROBABILITY),
      ),
    ).not.toBeNull();
  });

  test("defers just below the threshold", () => {
    expect(
      readClaimTriageSettlement(
        buildAnswer(
          ClaimVerdict.Unsupported,
          CLAIM_TRIAGE_SETTLE_MIN_PROBABILITY - 0.001,
        ),
      ),
    ).toBeNull();
  });

  // The invariant the whole pre-screen rests on: a decision model cannot cite, so
  // it must never write a verdict that requires a citation, however sure it is.
  test.each([
    ClaimVerdict.Corroborated,
    ClaimVerdict.PartiallyCorroborated,
    ClaimVerdict.Contradicted,
  ])("never settles %s, however confident", (verdict) => {
    expect(readClaimTriageSettlement(buildAnswer(verdict, 0.999))).toBeNull();
  });

  // Confidence describes the distribution's shape, not the pick's probability.
  test("reads the pick's probability, not the answer's confidence", () => {
    expect(
      readClaimTriageSettlement(buildAnswer(ClaimVerdict.Unsupported, 0.6, 0.99)),
    ).toBeNull();
  });

  test("defers a pick the distribution does not carry", () => {
    expect(
      readClaimTriageSettlement({
        type: DecisionQuestionType.Choice,
        choice: ClaimVerdict.Unsupported,
        probabilities: {},
        confidence: 0.99,
      }),
    ).toBeNull();
  });
});
