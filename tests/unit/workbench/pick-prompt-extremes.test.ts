import { describe, expect, test } from "vitest";
import { PromptScoreStatus } from "@/lib/enums/workbench";
import { pickPromptExtremes } from "@/lib/helpers/workbench/pick-prompt-extremes";
import type { WorkbenchPromptView } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildPrompt(
  id: string,
  qualityScore: number | null,
): WorkbenchPromptView {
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
    scoreStatus:
      qualityScore === null
        ? PromptScoreStatus.Pending
        : PromptScoreStatus.Scored,
    qualityScore,
    qualityDimensions: null,
    qualityRationale: null,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("pickPromptExtremes", () => {
  test("fewer than two scored prompts gives nothing", () => {
    expect(pickPromptExtremes([])).toBeNull();
    expect(
      pickPromptExtremes([buildPrompt("a", 4), buildPrompt("b", null)]),
    ).toBeNull();
  });

  test("every scored prompt tied gives nothing", () => {
    expect(
      pickPromptExtremes([buildPrompt("a", 3), buildPrompt("b", 3)]),
    ).toBeNull();
  });

  test("picks the highest and lowest, ignoring unscored prompts", () => {
    const extremes = pickPromptExtremes([
      buildPrompt("a", 3),
      buildPrompt("b", null),
      buildPrompt("c", 5),
      buildPrompt("d", 2),
    ]);
    expect(extremes?.strongest.id).toBe("c");
    expect(extremes?.weakest.id).toBe("d");
  });

  test("a tie goes to the earlier prompt", () => {
    const extremes = pickPromptExtremes([
      buildPrompt("a", 5),
      buildPrompt("b", 1),
      buildPrompt("c", 5),
      buildPrompt("d", 1),
    ]);
    expect(extremes?.strongest.id).toBe("a");
    expect(extremes?.weakest.id).toBe("b");
  });
});
