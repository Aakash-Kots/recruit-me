// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////
// Per-stage model IDs. The open-weight field moves monthly, so model choice is a
// constant here. Re-verify slugs against OpenRouter's API — a wrong one 404s.

/** Claim decomposition quality gates every downstream verdict. */
export const MODEL_CLAIM_EXTRACTION = "moonshotai/kimi-k3";

/** Adjudication is the product; DeepSeek is 5.2x/8.6x cheaper and routes wider. */
export const MODEL_CLAIM_ADJUDICATION = "deepseek/deepseek-v4-pro-0813";

/** Only a contradiction penalises anyone, so only a contradiction is re-bought. */
export const MODEL_CLAIM_ADJUDICATION_ESCALATION = "moonshotai/kimi-k3";

/** High volume, but summary quality feeds the embedding. */
export const MODEL_COMMIT_SUMMARY = "z-ai/glm-5.3-flash";

/** Natively multimodal, so it also handles scanned PDFs. */
export const MODEL_RESUME_PARSE = "z-ai/glm-5.3-flash";

/** Small parse on the user-facing latency path. */
export const MODEL_QUERY_UNDERSTANDING = "z-ai/glm-5.3-flash";

/** Suggestion quality is the product of the revise upsell; one call per click. */
export const MODEL_RESUME_ANALYSIS = "moonshotai/kimi-k3";

// Deliberately the same model family on both routes, so flipping the route does
// not silently recalibrate every stored score.
/** Free-tier default for the advisory per-prompt judge; verify the slug against Google's model list. */
export const MODEL_WORKBENCH_PROMPT_SCORE_GEMINI = "gemini-2.5-flash";

/** Paid fallback for the prompt judge via OpenRouter, when Gemini is not the resolved route. */
export const MODEL_WORKBENCH_PROMPT_SCORE_OPENROUTER =
  "google/gemini-2.5-flash";

// Reading a transcript for intent is the same reasoning-heavy work as adjudicating
// a claim, so it rides the same tier; OpenRouter only, on the ZDR body.
/** The reasoning-graph judge; verify the slug against OpenRouter's catalogue. */
export const MODEL_WORKBENCH_REASONING_GRAPH = "deepseek/deepseek-v4-pro-0813";

// Google's OpenAI-compatible endpoint is the reliable primary for this interactive
// feature; verify the slug against Google's model list — a wrong one 404s and the
// turn silently fails (a live streamed tool call is the only real check).
/** Primary (Google/Gemini) tool-calling model for the recruiter assessment chat. */
export const MODEL_RECRUITER_ASSESSMENT_CHAT = "gemini-3.8-flash";

// NVIDIA build (integrate.api.nvidia.com) is the fallback, tried only when the
// primary fails; NVIDIA-format slug, not OpenRouter's. It must stream `tool_calls`
// within the request timeout — many NVIDIA models 410/404 or hang on tool use, so
// verify a candidate with a live streamed tool call before changing this.
/** Fallback (NVIDIA build) tool-calling model for the recruiter assessment chat. */
export const MODEL_RECRUITER_ASSESSMENT_CHAT_FALLBACK = "openai/gpt-oss-20b";
