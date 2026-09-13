import { describe, expect, test } from "vitest";
import { computePromptGaps } from "@/lib/helpers/workbench/compute-prompt-gaps";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const at = (seconds: number): Date =>
  new Date(1_700_000_000_000 + seconds * 1000);

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("computePromptGaps", () => {
  test("the first prompt has nothing to wait on", () => {
    expect(
      computePromptGaps({
        promptOccurredAt: at(10),
        promptOccurredAts: [at(10)],
        turnCompletedAts: [],
      }),
    ).toEqual({ msSincePreviousPrompt: null, msSincePreviousTurnEnd: null });
  });

  test("measures against the latest earlier prompt and turn end", () => {
    expect(
      computePromptGaps({
        promptOccurredAt: at(60),
        promptOccurredAts: [at(60), at(5), at(20)],
        turnCompletedAts: [at(30), at(12)],
      }),
    ).toEqual({
      msSincePreviousPrompt: 40_000,
      msSincePreviousTurnEnd: 30_000,
    });
  });

  test("ignores events at or after the prompt", () => {
    expect(
      computePromptGaps({
        promptOccurredAt: at(60),
        promptOccurredAts: [at(60), at(90)],
        turnCompletedAts: [at(60), at(75)],
      }),
    ).toEqual({ msSincePreviousPrompt: null, msSincePreviousTurnEnd: null });
  });
});
