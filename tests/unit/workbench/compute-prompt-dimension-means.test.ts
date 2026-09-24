import { describe, expect, test } from "vitest";
import { PromptScoreStatus } from "@/lib/enums/workbench";
import { computePromptDimensionMeans } from "@/lib/helpers/workbench/compute-prompt-dimension-means";
import type { PromptQualityDimensions, WorkbenchPromptView } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildPrompt(id: string, dimensions: PromptQualityDimensions | null): WorkbenchPromptView {
  return {
    id,
    sessionEventId: `event-${id}`,
    agentSessionId: "session-1",
    occurredAt: new Date("2026-09-23T12:00:00Z"),
    text: "Add a rate limiter",
    textTruncated: false,
    charCount: 18,
    wordCount: 4,
    msSincePreviousPrompt: null,
    msSincePreviousTurnEnd: null,
    scoreStatus: dimensions === null ? PromptScoreStatus.Pending : PromptScoreStatus.Scored,
    qualityScore: dimensions === null ? null : 3,
    qualityDimensions: dimensions,
    qualityRationale: null,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("computePromptDimensionMeans", () => {
  test("no scored prompts gives nothing", () => {
    expect(computePromptDimensionMeans([])).toBeNull();
    expect(computePromptDimensionMeans([buildPrompt("a", null)])).toBeNull();
  });

  test("averages each dimension over the scored prompts only", () => {
    const means = computePromptDimensionMeans([
      buildPrompt("a", { specificity: 4, context: 2, decomposition: 3, verification: 1 }),
      buildPrompt("b", null),
      buildPrompt("c", { specificity: 5, context: 4, decomposition: 3, verification: 2 }),
    ]);
    expect(means).toEqual({
      means: { specificity: 4.5, context: 3, decomposition: 3, verification: 1.5 },
      weakest: "verification",
      scoredCount: 2,
    });
  });

  test("a tie for weakest goes to the earlier dimension", () => {
    const means = computePromptDimensionMeans([
      buildPrompt("a", { specificity: 4, context: 2, decomposition: 2, verification: 3 }),
    ]);
    expect(means?.weakest).toBe("context");
  });
});
