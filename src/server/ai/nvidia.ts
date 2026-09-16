import OpenAI from "openai";
import { env } from "@/env";
import {
  NVIDIA_MAX_RETRIES,
  NVIDIA_OPENAI_BASE_URL,
  NVIDIA_REQUEST_TIMEOUT_MS,
} from "@/lib/constants/nvidia";

// /////////////////////////////////////////////
/* Client */
// /////////////////////////////////////////////

// The `openai` package name refers to the wire protocol, not the provider —
// NVIDIA's build endpoint documents this SDK as its integration path. The key is
// required (the recruiter chat depends on it), so unlike Gemini this is never null.
/** NVIDIA build client. The recruiter assessment chat routes through here. */
export const nvidia = new OpenAI({
  baseURL: NVIDIA_OPENAI_BASE_URL,
  apiKey: env.NVIDIA_API_KEY,
  timeout: NVIDIA_REQUEST_TIMEOUT_MS,
  maxRetries: NVIDIA_MAX_RETRIES,
});
