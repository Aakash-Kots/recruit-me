import {
  BAKEOFF_CHARACTERS_PER_TOKEN,
  BAKEOFF_ESTIMATED_COMPLETION_TOKENS,
} from "@/lib/constants/bakeoff";
import { ContentPartType } from "@/lib/enums/ai";
import type { CompletionMessage } from "@/lib/types/ai";
import type {
  BakeoffCostEstimate,
  BakeoffModelPricing,
} from "@/lib/types/bakeoff";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EstimateCompletionCostInput = {
  pricing: BakeoffModelPricing;
  /** Prompts already rendered by the production message builder. */
  messageSets: CompletionMessage[][];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Count the characters a model will actually read in one rendered prompt. */
function readPromptCharacterCount(messages: CompletionMessage[]): number {
  return messages.reduce((total, message) => {
    if (typeof message.content === "string") return total + message.content.length;

    // Text parts only. A file part carries base64, which the model never reads
    // as prompt characters and which would fabricate an enormous estimate.
    return (
      total +
      message.content
        .filter((part) => part.type === ContentPartType.Text)
        .reduce((partTotal, part) => partTotal + part.text.length, 0)
    );
  }, 0);
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Three things this deliberately does not model, each in the conservative
// direction: no cache discount, so the rubric prefix is charged every time and
// the real run's saving shows up as the estimate-to-actual gap; no retry
// multiplier, because inflating every estimate by the attempt ceiling would make
// the spend ceiling useless; and reasoning tokens priced as ordinary output.
/** Price one arm's whole run against live list pricing, before spending. */
export function estimateCompletionCost(
  input: EstimateCompletionCostInput,
): BakeoffCostEstimate {
  const characterCount = input.messageSets.reduce(
    (total, messages) => total + readPromptCharacterCount(messages),
    0,
  );

  const estimatedPromptTokens = Math.ceil(
    characterCount / BAKEOFF_CHARACTERS_PER_TOKEN,
  );
  const estimatedCompletionTokens =
    input.messageSets.length * BAKEOFF_ESTIMATED_COMPLETION_TOKENS;

  return {
    modelSlug: input.pricing.modelSlug,
    fixtureCount: input.messageSets.length,
    estimatedPromptTokens,
    estimatedCompletionTokens,
    estimatedCostUsd:
      estimatedPromptTokens * input.pricing.promptUsdPerToken +
      estimatedCompletionTokens * input.pricing.completionUsdPerToken,
  };
}
