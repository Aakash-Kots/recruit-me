import { z } from "zod/v4";
import {
  OPENROUTER_NANO_USD_PER_CREDIT,
  OPENROUTER_SYSTEM_ONE_PATH,
  OPENROUTER_SYSTEM_ONE_PROVIDER_PREFERENCES,
  OPENROUTER_SYSTEM_ONE_TIMEOUT_MS,
} from "@/lib/constants/openrouter";
import { DecisionCompletionError } from "@/lib/errors/ai";
import {
  decisionChoiceAnswerSchema,
  systemOneResponseSchema,
} from "@/lib/schemas";
import type {
  ChoiceDecisionInput,
  ChoiceDecisionResult,
  OpenRouterUsage,
} from "@/lib/types/ai";
import { openrouter } from "@/server/ai/openrouter";
import { recordLlmUsage } from "@/server/observability/record-llm-usage";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The API answers a map of named questions; one is asked per call, so the key is
// fixed. It is never shown to the model.
const DECISION_QUESTION_KEY = "decision";

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Ask a System One decision model one pick-one question about a state. Throws
 * rather than guessing, so every caller can fall through to a language model.
 */
export async function createChoiceDecision(
  input: ChoiceDecisionInput,
): Promise<ChoiceDecisionResult> {
  // Through the shared client rather than TypeSafe's SDK: one key, one base URL,
  // and the same transport retries every other vendor call gets.
  const raw = await openrouter.post<unknown>(OPENROUTER_SYSTEM_ONE_PATH, {
    body: {
      model: input.model,
      state: input.state,
      questions: { [DECISION_QUESTION_KEY]: input.question },
      provider: OPENROUTER_SYSTEM_ONE_PROVIDER_PREFERENCES,
    },
    timeout: OPENROUTER_SYSTEM_ONE_TIMEOUT_MS,
  });

  const envelope = systemOneResponseSchema.safeParse(raw);
  if (!envelope.success) {
    throw new DecisionCompletionError(
      `System One returned an unreadable response: ${z.prettifyError(envelope.error)}`,
    );
  }

  const { cost } = envelope.data.usage;
  const usage: OpenRouterUsage = {
    promptTokens: envelope.data.usage.input_tokens,
    completionTokens: envelope.data.usage.output_tokens,
    cachedPromptTokens: null,
    cacheWriteTokens: null,
    costNanoUsd:
      cost === null || cost === undefined
        ? null
        : Math.round(cost * OPENROUTER_NANO_USD_PER_CREDIT),
  };
  const servingProvider = envelope.data.provider ?? null;

  // Recorded before the answer is checked: an unusable answer was still billed.
  await recordLlmUsage({
    stage: input.stage,
    modelId: envelope.data.model,
    providerSlug: servingProvider,
    ...usage,
  });

  const answer = decisionChoiceAnswerSchema.safeParse(
    envelope.data.answers[DECISION_QUESTION_KEY],
  );
  if (!answer.success) {
    throw new DecisionCompletionError(
      `System One did not answer the choice it was asked: ${z.prettifyError(answer.error)}`,
    );
  }

  // Checked against the question, since the schema cannot know its options: a
  // pick outside them would otherwise read as a verdict nobody offered.
  if (!Object.hasOwn(input.question.criteria, answer.data.choice)) {
    throw new DecisionCompletionError(
      `System One picked "${answer.data.choice}", which was not an option`,
    );
  }

  return {
    answer: answer.data,
    servingModel: envelope.data.model,
    servingProvider,
    usage,
  };
}
