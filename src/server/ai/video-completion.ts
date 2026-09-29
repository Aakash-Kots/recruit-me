import { z } from "zod/v4";
import { GEMINI_MODEL_PRICES } from "@/lib/constants/ai-key-prices";
import { EMPTY_AI_RESPONSE_USAGE } from "@/lib/constants/ai-keys";
import { MODEL_RECORDING_OBSERVATION } from "@/lib/constants/models";
import { DEFAULT_RECORDING_OBSERVATION_TUNING } from "@/lib/constants/recording-observation-media";
import {
  GEMINI_MAX_VIDEOS_PER_REQUEST,
  RECORDING_OBSERVATION_TIMEOUT_MS,
} from "@/lib/constants/recording-observations";
import { LlmProvider, MessageRole } from "@/lib/enums/ai";
import { AiUsageFormat } from "@/lib/enums/ai-keys";
import {
  GeminiCompletionError,
  GeminiNotConfiguredError,
} from "@/lib/errors/ai";
import { accumulateAiUsage } from "@/lib/helpers/ai-key/accumulate-ai-usage";
import { findAiModelPrice } from "@/lib/helpers/ai-key/find-ai-model-price";
import { priceAiUsage } from "@/lib/helpers/ai-key/price-ai-usage";
import { buildWindowVideoParts } from "@/lib/helpers/recording-observations/build-window-video-parts";
import type { OpenRouterUsage } from "@/lib/types/ai";
import type {
  VideoCompletionInput,
  VideoCompletionResult,
} from "@/lib/types/recording-observations";
import { gemini } from "@/server/ai/gemini";
import { toGeminiError } from "@/server/ai/to-gemini-error";
import { recordLlmUsage } from "@/server/observability/record-llm-usage";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Parse the model's JSON answer, throwing a typed error carrying the billed usage when it is not JSON. */
function parseAnswerJson(text: string, usage: OpenRouterUsage): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new GeminiCompletionError(
      `Gemini's answer was not JSON: ${text.slice(0, 200)}`,
      usage,
    );
  }
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Ask Gemini a schema-validated question about uploaded recording clips. Every
 * call is ledgered, and the usage is returned so the caller can bill its eval run.
 */
export async function createVideoCompletion<TResult>(
  input: VideoCompletionInput<TResult>,
): Promise<VideoCompletionResult<TResult>> {
  const client = gemini;
  if (client === null) throw new GeminiNotConfiguredError();
  if (input.clips.length > GEMINI_MAX_VIDEOS_PER_REQUEST) {
    throw new GeminiCompletionError(
      `A window of ${input.clips.length} clips exceeds Gemini's ${GEMINI_MAX_VIDEOS_PER_REQUEST}-video limit`,
    );
  }

  const tuning = input.tuning ?? DEFAULT_RECORDING_OBSERVATION_TUNING;
  const { $schema: _ignored, ...responseJsonSchema } = z.toJSONSchema(
    input.schema,
    { io: "output" },
  );

  const response = await client.models
    .generateContent({
      model: MODEL_RECORDING_OBSERVATION,
      contents: [
        {
          role: MessageRole.User,
          parts: buildWindowVideoParts({
            contextText: input.contextText,
            clips: input.clips,
            fps: tuning.fps,
          }),
        },
      ],
      config: {
        systemInstruction: input.systemPrompt,
        mediaResolution: tuning.mediaResolution,
        responseMimeType: "application/json",
        responseJsonSchema,
        httpOptions: { timeout: RECORDING_OBSERVATION_TIMEOUT_MS },
      },
    })
    .catch((error: unknown) => {
      throw toGeminiError(error);
    });

  // Gemini reports tokens but no cost, so the call is priced from the same table
  // the candidate key proxy meters Gemini with. No usage means an unknown cost, not a free one.
  const { tokens } = accumulateAiUsage({
    format: AiUsageFormat.GeminiGenerateContent,
    usage: EMPTY_AI_RESPONSE_USAGE,
    event: response,
  });
  const price = findAiModelPrice({
    prices: GEMINI_MODEL_PRICES,
    model: MODEL_RECORDING_OBSERVATION,
  });
  const usage: OpenRouterUsage = {
    promptTokens: tokens.inputTokens + tokens.cacheReadTokens,
    completionTokens: tokens.outputTokens,
    cachedPromptTokens: tokens.cacheReadTokens,
    cacheWriteTokens: null,
    costNanoUsd:
      price === null || response.usageMetadata === undefined
        ? null
        : priceAiUsage({ tokens, price, costMultiplier: 1 }),
  };

  // Recorded before the answer is checked: an unusable answer was still billed.
  const modelId = response.modelVersion ?? MODEL_RECORDING_OBSERVATION;
  await recordLlmUsage({
    stage: input.stage,
    modelId,
    providerSlug: LlmProvider.Gemini,
    ...usage,
  });

  const text = response.text;
  if (text === undefined || text.length === 0) {
    throw new GeminiCompletionError(
      `Gemini returned no text (finish reason ${response.candidates?.[0]?.finishReason ?? "unknown"})`,
      usage,
    );
  }

  const parsed = input.schema.safeParse(parseAnswerJson(text, usage));
  if (!parsed.success) {
    throw new GeminiCompletionError(
      `Gemini's answer failed its schema: ${z.prettifyError(parsed.error)}`,
      usage,
    );
  }

  return { data: parsed.data, modelId, usage };
}
