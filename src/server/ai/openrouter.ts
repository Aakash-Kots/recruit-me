import OpenAI from "openai";
import { env } from "@/env";

// /////////////////////////////////////////////
/* Client */
// /////////////////////////////////////////////

// The `openai` package name refers to the wire protocol, not the provider —
// OpenRouter documents this SDK as its integration path. Nothing reaches OpenAI.
/** OpenRouter client. All LLM calls route through here — never a vendor SDK. */
export const openrouter = new OpenAI({
  baseURL: "https://openrouter.ai/api/v1",
  apiKey: env.OPENROUTER_API_KEY,
});
