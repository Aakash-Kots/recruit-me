import { describe, expect, test } from "vitest";
import { describePromptDimensions } from "@/lib/helpers/workbench/describe-prompt-dimensions";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("describePromptDimensions", () => {
  test("names the strongest and weakest dimensions", () => {
    expect(
      describePromptDimensions({
        means: {
          specificity: 3.2,
          context: 4.1,
          decomposition: 3.5,
          verification: 2.9,
        },
        weakest: "verification",
        scoredCount: 6,
      }),
    ).toBe("Strongest on context, weakest on verification.");
  });

  test("reads as even when the extremes print the same", () => {
    expect(
      describePromptDimensions({
        means: {
          specificity: 3.42,
          context: 3.44,
          decomposition: 3.4,
          verification: 3.41,
        },
        weakest: "decomposition",
        scoredCount: 3,
      }),
    ).toBe("Even across all four dimensions, at 3.4 of 5.");
  });
});
