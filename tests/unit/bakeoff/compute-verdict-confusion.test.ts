import { describe, expect, test } from "vitest";
import { BAKEOFF_CONFUSION_VERDICTS } from "@/lib/constants/bakeoff";
import { ClaimVerdict } from "@/lib/enums/claims";
import { computeVerdictConfusion } from "@/lib/helpers/bakeoff/compute-verdict-confusion";
import type { BakeoffFixtureOutcome } from "@/lib/types/bakeoff";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildOutcome(overrides: {
  expectedVerdict: ClaimVerdict;
  producedVerdict?: ClaimVerdict;
  acceptableVerdicts?: ClaimVerdict[];
}): BakeoffFixtureOutcome {
  const produced = overrides.producedVerdict;

  return {
    fixtureId: `fixture-${overrides.expectedVerdict}-${produced ?? "none"}`,
    expectedVerdict: overrides.expectedVerdict,
    acceptableVerdicts: overrides.acceptableVerdicts ?? [],
    failureReason: produced === undefined ? "the call threw" : null,
    citation: null,
    call:
      produced === undefined
        ? null
        : {
            fixtureId: "fixture",
            modelSlug: "vendor/model",
            servingModel: "vendor/model",
            servingProvider: "someprovider",
            attemptCount: 1,
            usage: {
              promptTokens: 0,
              completionTokens: 0,
              cachedPromptTokens: null,
              cacheWriteTokens: null,
              costNanoUsd: null,
            },
            verdict: produced,
            confidence: 0.8,
            rationale: "",
            citedRepositoryNumbers: [],
            citedCommitNumbers: [],
            latencyMs: 0,
          },
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("computeVerdictConfusion", () => {
  // An absent key and a zero are different answers to a reader of the run file,
  // so every cell exists whether or not anything landed in it.
  test("every cell of the matrix exists even with no input", () => {
    const confusion = computeVerdictConfusion([]);

    for (const expected of BAKEOFF_CONFUSION_VERDICTS) {
      for (const produced of BAKEOFF_CONFUSION_VERDICTS) {
        expect(confusion[expected][produced]).toBe(0);
      }
    }
  });

  test("the matrix is square over every verdict", () => {
    const confusion = computeVerdictConfusion([]);

    expect(Object.keys(confusion)).toHaveLength(
      BAKEOFF_CONFUSION_VERDICTS.length,
    );
  });

  test("an answer lands in the expected row and the produced column", () => {
    const confusion = computeVerdictConfusion([
      buildOutcome({
        expectedVerdict: ClaimVerdict.Unsupported,
        producedVerdict: ClaimVerdict.Contradicted,
      }),
    ]);

    expect(
      confusion[ClaimVerdict.Unsupported][ClaimVerdict.Contradicted],
    ).toBe(1);
    expect(
      confusion[ClaimVerdict.Contradicted][ClaimVerdict.Unsupported],
    ).toBe(0);
  });

  test("repeated answers accumulate in one cell", () => {
    const confusion = computeVerdictConfusion([
      buildOutcome({
        expectedVerdict: ClaimVerdict.Corroborated,
        producedVerdict: ClaimVerdict.Corroborated,
      }),
      buildOutcome({
        expectedVerdict: ClaimVerdict.Corroborated,
        producedVerdict: ClaimVerdict.Corroborated,
      }),
    ]);

    expect(
      confusion[ClaimVerdict.Corroborated][ClaimVerdict.Corroborated],
    ).toBe(2);
  });

  test("a fixture that produced no answer is not counted", () => {
    const confusion = computeVerdictConfusion([
      buildOutcome({ expectedVerdict: ClaimVerdict.Corroborated }),
    ]);

    const total = BAKEOFF_CONFUSION_VERDICTS.reduce(
      (sum, expected) =>
        sum +
        BAKEOFF_CONFUSION_VERDICTS.reduce(
          (rowSum, produced) => rowSum + confusion[expected][produced],
          0,
        ),
      0,
    );
    expect(total).toBe(0);
  });

  // The matrix is raw observation. Folding tolerance in would make the
  // corroborated-versus-partial cell unreadable.
  test("acceptableVerdicts does not move an answer between cells", () => {
    const tolerant = computeVerdictConfusion([
      buildOutcome({
        expectedVerdict: ClaimVerdict.Corroborated,
        producedVerdict: ClaimVerdict.PartiallyCorroborated,
        acceptableVerdicts: [ClaimVerdict.PartiallyCorroborated],
      }),
    ]);

    expect(
      tolerant[ClaimVerdict.Corroborated][ClaimVerdict.PartiallyCorroborated],
    ).toBe(1);
    expect(
      tolerant[ClaimVerdict.Corroborated][ClaimVerdict.Corroborated],
    ).toBe(0);
  });

  test("the input array is not mutated", () => {
    const outcomes = [
      buildOutcome({
        expectedVerdict: ClaimVerdict.Corroborated,
        producedVerdict: ClaimVerdict.Corroborated,
      }),
    ];
    const before = JSON.stringify(outcomes);
    computeVerdictConfusion(outcomes);

    expect(JSON.stringify(outcomes)).toBe(before);
  });
});
