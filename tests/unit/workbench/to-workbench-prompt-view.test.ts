import { describe, expect, test } from "vitest";
import { toWorkbenchPromptView } from "@/lib/helpers/workbench/to-workbench-prompt-view";
import type { PromptSubmittedPayload } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const OCCURRED_AT = new Date("2026-09-12T10:00:00.000Z");

const PAYLOAD: PromptSubmittedPayload = {
  text: "add a test for the empty case",
  textTruncated: false,
  charCount: 29,
  wordCount: 7,
  composeMs: 4000,
  pastedCharCount: 0,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toWorkbenchPromptView", () => {
  test("a prompt event carries its text, counts, and the gaps measured before it", () => {
    expect(
      toWorkbenchPromptView({
        sessionEventId: "ev_1",
        agentSessionId: "as_1",
        payload: PAYLOAD,
        occurredAt: OCCURRED_AT,
        gaps: { msSincePreviousPrompt: 12_000, msSincePreviousTurnEnd: 3_000 },
      }),
    ).toEqual({
      sessionEventId: "ev_1",
      agentSessionId: "as_1",
      occurredAt: OCCURRED_AT,
      text: "add a test for the empty case",
      textTruncated: false,
      charCount: 29,
      wordCount: 7,
      msSincePreviousPrompt: 12_000,
      msSincePreviousTurnEnd: 3_000,
    });
  });

  test("a session's first prompt has no gaps", () => {
    const view = toWorkbenchPromptView({
      sessionEventId: "ev_1",
      agentSessionId: "as_1",
      payload: PAYLOAD,
      occurredAt: OCCURRED_AT,
      gaps: { msSincePreviousPrompt: null, msSincePreviousTurnEnd: null },
    });

    expect(view.msSincePreviousPrompt).toBeNull();
    expect(view.msSincePreviousTurnEnd).toBeNull();
  });
});
