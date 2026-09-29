import { GoogleGenAI } from "@google/genai";
import { env } from "@/env";
import {
  GEMINI_MAX_ATTEMPTS,
  GEMINI_REQUEST_TIMEOUT_MS,
} from "@/lib/constants/gemini";

// /////////////////////////////////////////////
/* Client */
// /////////////////////////////////////////////

// The one direct vendor LLM client: OpenRouter cannot take a Files API upload,
// per-clip fps or media resolution. Null rather than keyless, so a checkout
// without Gemini fails at the call that needs it, not at import.
/** Gemini client for recording video, or null when no key is configured. */
export const gemini: GoogleGenAI | null =
  env.GEMINI_API_KEY === undefined
    ? null
    : new GoogleGenAI({
        apiKey: env.GEMINI_API_KEY,
        httpOptions: {
          timeout: GEMINI_REQUEST_TIMEOUT_MS,
          retryOptions: { attempts: GEMINI_MAX_ATTEMPTS },
        },
      });
