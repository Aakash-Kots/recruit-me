import { describe, expect, test } from "vitest";
import { PromptScoreStatus } from "@/lib/enums/workbench";
import { toWorkbenchPromptView } from "@/lib/helpers/workbench/to-workbench-prompt-view";
import type {
  PromptSubmittedPayload,
  StoredWorkbenchPrompt,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const occurredAt = new Date("2026-09-12T10:00:00.000Z");

const payload: PromptSubmittedPayload = {
  text: "add a test for the empty case",
  textTruncated: false,
  charCount: 29,
  wordCount: 7,
  composeMs: 4000,
  pastedCharCount: 0,
};

const dimensions = {
  specificity: 4,
  context: 3,
  decomposition: 5,
  verification: 5,
};

function storedPrompt(
  overrides: Partial<StoredWorkbenchPrompt>,
): StoredWorkbenchPrompt {
  return {
    id: "ap_1",
    sessionEventId: "ev_1",
    agentSessionId: "as_1",
    charCount: 29,
    wordCount: 7,
    msSincePreviousPrompt: 12_000,
    msSincePreviousTurnEnd: 3_000,
    scoreStatus: PromptScoreStatus.Pending,
    qualityScore: null,
    qualityDimensions: null,
    qualityRationale: null,
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toWorkbenchPromptView", () => {
  test("a pending prompt carries its text and timing with no score", () => {
    expect(
      toWorkbenchPromptView({ prompt: storedPrompt({}), payload, occurredAt }),
    ).toEqual({
      id: "ap_1",
      sessionEventId: "ev_1",
      agentSessionId: "as_1",
      occurredAt,
      text: "add a test for the empty case",
      textTruncated: false,
      charCount: 29,
      wordCount: 7,
      msSincePreviousPrompt: 12_000,
      msSincePreviousTurnEnd: 3_000,
      scoreStatus: PromptScoreStatus.Pending,
      qualityScore: null,
      qualityDimensions: null,
      qualityRationale: null,
    });
  });

  test("a scored prompt surfaces the score, dimensions, and rationale", () => {
    const view = toWorkbenchPromptView({
      prompt: storedPrompt({
        scoreStatus: PromptScoreStatus.Scored,
        qualityScore: 4,
        qualityDimensions: dimensions,
        qualityRationale: "Asks for proof on a narrow change.",
      }),
      payload,
      occurredAt,
    });

    expect(view.scoreStatus).toBe(PromptScoreStatus.Scored);
    expect(view.qualityScore).toBe(4);
    expect(view.qualityDimensions).toEqual(dimensions);
    expect(view.qualityRationale).toBe("Asks for proof on a narrow change.");
  });

  test("a failed prompt hides any score fields left on the row", () => {
    const view = toWorkbenchPromptView({
      prompt: storedPrompt({
        scoreStatus: PromptScoreStatus.Failed,
        qualityScore: 5,
        qualityDimensions: dimensions,
        qualityRationale: "stale",
      }),
      payload,
      occurredAt,
    });

    expect(view.scoreStatus).toBe(PromptScoreStatus.Failed);
    expect(view.qualityScore).toBeNull();
    expect(view.qualityDimensions).toBeNull();
    expect(view.qualityRationale).toBeNull();
  });

  test("an unknown stored status reads as pending", () => {
    expect(
      toWorkbenchPromptView({
        prompt: storedPrompt({ scoreStatus: "unknown" }),
        payload,
        occurredAt,
      }).scoreStatus,
    ).toBe(PromptScoreStatus.Pending);
  });
});
