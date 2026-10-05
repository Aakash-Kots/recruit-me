import { describe, expect, test } from "vitest";
import { PromptIntent, PromptScope } from "@/lib/enums/capture";
import { verifyPromptIntentLabels } from "@/lib/helpers/capture-annotations/verify-prompt-intent-labels";
import type { PromptIntentItem } from "@/lib/types/capture-annotations";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ITEMS: readonly PromptIntentItem[] = [
  {
    turnId: "turn-1",
    promptText: "Please   fix the\nfailing login test",
    previousReply: "I could also refactor the auth module.",
  },
  {
    turnId: "turn-2",
    promptText: "yes",
    previousReply: "Shall I refactor the auth module?",
  },
];

const UNCLEAR = {
  intent: PromptIntent.Unclear,
  scope: PromptScope.Unclear,
  quote: null,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("verifyPromptIntentLabels", () => {
  test("keeps a label whose quote is in the prompt once whitespace collapses", () => {
    const [first] = verifyPromptIntentLabels({
      items: ITEMS,
      labels: [
        {
          item: 1,
          intent: PromptIntent.Fix,
          scope: PromptScope.OnePart,
          quote: "fix the   failing login",
        },
      ],
    });

    expect(first).toEqual({
      turnId: "turn-1",
      intent: PromptIntent.Fix,
      scope: PromptScope.OnePart,
      quote: "fix the failing login",
    });
  });

  test("makes a label unclear when its quote is empty or only in the reply", () => {
    const labels = verifyPromptIntentLabels({
      items: ITEMS,
      labels: [
        {
          item: 1,
          intent: PromptIntent.Fix,
          scope: PromptScope.OnePart,
          quote: "  ",
        },
        {
          item: 2,
          intent: PromptIntent.Refactor,
          scope: PromptScope.OnePart,
          quote: "refactor the auth module",
        },
      ],
    });

    expect(labels).toEqual([
      { turnId: "turn-1", ...UNCLEAR },
      { turnId: "turn-2", ...UNCLEAR },
    ]);
  });

  test("labels a skipped item unclear and keeps the first of two labels", () => {
    const labels = verifyPromptIntentLabels({
      items: ITEMS,
      labels: [
        {
          item: 1,
          intent: PromptIntent.Fix,
          scope: PromptScope.OnePart,
          quote: "fix",
        },
        {
          item: 1,
          intent: PromptIntent.Verify,
          scope: PromptScope.SmallTweak,
          quote: "login test",
        },
      ],
    });

    expect(labels).toEqual([
      {
        turnId: "turn-1",
        intent: PromptIntent.Fix,
        scope: PromptScope.OnePart,
        quote: "fix",
      },
      { turnId: "turn-2", ...UNCLEAR },
    ]);
  });
});
