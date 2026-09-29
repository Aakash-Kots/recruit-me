import OpenAI from "openai";
import { env } from "@/env";
import {
  OPENROUTER_API_BASE_URL,
  OPENROUTER_MAX_RETRIES,
  OPENROUTER_REQUEST_TIMEOUT_MS,
} from "@/lib/constants/openrouter";

// /////////////////////////////////////////////
/* Client */
// /////////////////////////////////////////////

// The `openai` package name refers to the wire protocol, not the provider —
// OpenRouter documents this SDK as its integration path. Nothing reaches OpenAI.
//
// Both bounds are set explicitly: the SDK defaults to ten minutes and retries
// timeouts, which compose into half an hour of a caller waiting on a request
// that never reports having failed.
/** OpenRouter client. All LLM calls route through here, except recording video (`gemini.ts`). */
export const openrouter = new OpenAI({
  baseURL: OPENROUTER_API_BASE_URL,
  apiKey: env.OPENROUTER_API_KEY,
  timeout: OPENROUTER_REQUEST_TIMEOUT_MS,
  maxRetries: OPENROUTER_MAX_RETRIES,
});
