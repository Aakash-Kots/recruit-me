import { AiKeyProvider } from "@/lib/enums/ai-keys";
import type { AiProviderAdapter } from "@/lib/types/ai-keys";
import { anthropicAdapter } from "@/server/services/ai-key-proxy/anthropic";
import { geminiAdapter } from "@/server/services/ai-key-proxy/gemini";
import { openAiAdapter } from "@/server/services/ai-key-proxy/openai";
import { openRouterAdapter } from "@/server/services/ai-key-proxy/openrouter";

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** The adapter the proxy forwards, meters and verifies each provider through. */
export const AI_PROVIDER_ADAPTERS: Readonly<
  Record<AiKeyProvider, AiProviderAdapter>
> = {
  [AiKeyProvider.Anthropic]: anthropicAdapter,
  [AiKeyProvider.OpenAi]: openAiAdapter,
  [AiKeyProvider.OpenRouter]: openRouterAdapter,
  [AiKeyProvider.Gemini]: geminiAdapter,
};
