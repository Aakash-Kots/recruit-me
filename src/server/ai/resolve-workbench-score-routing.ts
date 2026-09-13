import { env } from "@/env";
import {
  MODEL_WORKBENCH_PROMPT_SCORE_GEMINI,
  MODEL_WORKBENCH_PROMPT_SCORE_OPENROUTER,
} from "@/lib/constants/models";
import { LlmProvider } from "@/lib/enums/ai";
import type { WorkbenchScoreRouting } from "@/lib/types/ai";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Fails toward a route that works: Gemini without a key becomes OpenRouter, and
// the fallback is legible after the fact in the row's scoringModelId.
/** Which endpoint and model the prompt judge uses under the current environment. */
export function resolveWorkbenchScoreRouting(): WorkbenchScoreRouting {
  if (
    env.WORKBENCH_PROMPT_SCORE_PROVIDER === LlmProvider.Gemini &&
    env.GEMINI_API_KEY !== undefined
  ) {
    return {
      provider: LlmProvider.Gemini,
      model: MODEL_WORKBENCH_PROMPT_SCORE_GEMINI,
    };
  }
  return {
    provider: LlmProvider.OpenRouter,
    model: MODEL_WORKBENCH_PROMPT_SCORE_OPENROUTER,
  };
}
