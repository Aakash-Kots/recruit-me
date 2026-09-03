import { describe, expect, test } from "vitest";
import {
  BAKEOFF_CHARACTERS_PER_TOKEN,
  BAKEOFF_ESTIMATED_COMPLETION_TOKENS,
} from "@/lib/constants/bakeoff";
import { ContentPartType, MessageRole } from "@/lib/enums/ai";
import { estimateCompletionCost } from "@/lib/helpers/bakeoff/estimate-completion-cost";
import type { CompletionMessage } from "@/lib/types/ai";
import type { BakeoffModelPricing } from "@/lib/types/bakeoff";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PRICING: BakeoffModelPricing = {
  modelSlug: "vendor/model",
  promptUsdPerToken: 0.000_003,
  completionUsdPerToken: 0.000_015,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("estimateCompletionCost", () => {
  test("prompt tokens come from the character count and the divisor", () => {
    const messages: CompletionMessage[] = [
      { role: MessageRole.System, content: "a".repeat(70) },
    ];
    const estimate = estimateCompletionCost({
      pricing: PRICING,
      messageSets: [messages],
    });

    expect(estimate.estimatedPromptTokens).toBe(
      Math.ceil(70 / BAKEOFF_CHARACTERS_PER_TOKEN),
    );
  });

  test("every turn of every set contributes", () => {
    const messages: CompletionMessage[] = [
      { role: MessageRole.System, content: "a".repeat(35) },
      { role: MessageRole.User, content: "b".repeat(35) },
    ];
    const estimate = estimateCompletionCost({
      pricing: PRICING,
      messageSets: [messages, messages],
    });

    expect(estimate.estimatedPromptTokens).toBe(
      Math.ceil(140 / BAKEOFF_CHARACTERS_PER_TOKEN),
    );
    expect(estimate.fixtureCount).toBe(2);
  });

  test("completion tokens are the flat estimate per fixture", () => {
    const estimate = estimateCompletionCost({
      pricing: PRICING,
      messageSets: [
        [{ role: MessageRole.System, content: "x" }],
        [{ role: MessageRole.System, content: "y" }],
      ],
    });

    expect(estimate.estimatedCompletionTokens).toBe(
      2 * BAKEOFF_ESTIMATED_COMPLETION_TOKENS,
    );
  });

  test("cost multiplies each token count by its own rate", () => {
    const estimate = estimateCompletionCost({
      pricing: PRICING,
      messageSets: [[{ role: MessageRole.System, content: "a".repeat(70) }]],
    });

    expect(estimate.estimatedCostUsd).toBeCloseTo(
      estimate.estimatedPromptTokens * PRICING.promptUsdPerToken +
        estimate.estimatedCompletionTokens * PRICING.completionUsdPerToken,
      12,
    );
  });

  // A file part carries base64 the model never reads as prompt characters, and
  // counting it would fabricate an enormous estimate.
  test("an attached file contributes no prompt characters", () => {
    const withFile: CompletionMessage[] = [
      {
        role: MessageRole.User,
        content: [
          { type: ContentPartType.Text, text: "a".repeat(70) },
          {
            type: ContentPartType.File,
            file: { filename: "resume.pdf", file_data: "z".repeat(100_000) },
          },
        ],
      },
    ];
    const estimate = estimateCompletionCost({
      pricing: PRICING,
      messageSets: [withFile],
    });

    expect(estimate.estimatedPromptTokens).toBe(
      Math.ceil(70 / BAKEOFF_CHARACTERS_PER_TOKEN),
    );
  });

  test("an empty set costs zero rather than NaN", () => {
    const estimate = estimateCompletionCost({
      pricing: PRICING,
      messageSets: [],
    });

    expect(estimate.estimatedPromptTokens).toBe(0);
    expect(estimate.estimatedCompletionTokens).toBe(0);
    expect(estimate.estimatedCostUsd).toBe(0);
  });

  test("the estimate carries the slug it was priced for", () => {
    expect(
      estimateCompletionCost({ pricing: PRICING, messageSets: [] }).modelSlug,
    ).toBe(PRICING.modelSlug);
  });
});
