import OpenAI from "openai";
import { env } from "@/env";
import {
  GEMINI_MAX_RETRIES,
  GEMINI_OPENAI_BASE_URL,
  GEMINI_REQUEST_TIMEOUT_MS,
} from "@/lib/constants/gemini";

// /////////////////////////////////////////////
/* Client */
// /////////////////////////////////////////////

// Null rather than a client with no key: the SDK throws at construction without
// one, and this module is imported on every structured-completion path, so a
// checkout without Gemini would otherwise fail at import rather than at routing.
/** Gemini's OpenAI-compatible client, or null when no key is configured. */
export const gemini: OpenAI | null =
  env.GEMINI_API_KEY === undefined
    ? null
    : new OpenAI({
        baseURL: GEMINI_OPENAI_BASE_URL,
        apiKey: env.GEMINI_API_KEY,
        timeout: GEMINI_REQUEST_TIMEOUT_MS,
        maxRetries: GEMINI_MAX_RETRIES,
      });
