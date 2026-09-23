// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////
// Every production stage routes its primary call to union-alpha; the per-stage
// MODEL_* constants below are the fallbacks tried when union-alpha errors or its
// endpoint cannot honour the request's params. The recruiter chat is the one
// exception — it inverts this (Gemini primary, union-alpha fallback) because
// union-alpha's tool-calling endpoint is rate-limited too heavily to lead an
// interactive turn. The open-weight field moves monthly, so model choice is a
// constant here — re-verify slugs against OpenRouter's API — a wrong one 404s.

// A stealth model under evaluation as the single primary across every stage; if it
// fails or a required param is unsupported, OpenRouter routes to the stage fallback.
/** Primary model for every production LLM stage, routed via OpenRouter. */
export const MODEL_UNION_ALPHA = "stealth/union-alpha";

/** Claim decomposition quality gates every downstream verdict. */
export const MODEL_CLAIM_EXTRACTION = "moonshotai/kimi-k3";

/** Adjudication is the product; DeepSeek is 5.2x/8.6x cheaper and routes wider. */
export const MODEL_CLAIM_ADJUDICATION = "deepseek/deepseek-v4-pro-0813";

// A decision model, not a language model: it picks a verdict with a probability
// and cannot write a rationale or cite a row, so it only ever settles the verdicts
// that need neither. Called directly, never through union-alpha. Pinned, not
// jev-latest, so a verdict can be traced to the weights that reached it.
/** Pre-screen that settles a claim before the adjudicator is paid for it. */
export const MODEL_CLAIM_TRIAGE = "typesafe/jev-1.13";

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

/** Fallback for the advisory per-prompt judge; verify the slug against OpenRouter's catalogue. */
export const MODEL_WORKBENCH_PROMPT_SCORE = "google/gemini-2.5-flash";

// Reading a transcript for intent is the same reasoning-heavy work as adjudicating
// a claim, so it rides the same tier; OpenRouter only, on the ZDR body.
/** The reasoning-graph judge; verify the slug against OpenRouter's catalogue. */
export const MODEL_WORKBENCH_REASONING_GRAPH = "deepseek/deepseek-v4-pro-0813";

// Google's OpenAI-compatible endpoint leads this interactive feature; union-alpha
// is its fallback, since union-alpha's tool-calling endpoint 429s too often to lead.
// Verify the slug against Google's model list — a wrong one 404s and the turn
// silently fails (a live streamed tool call is the only real check).
/** Primary (Google/Gemini) tool-calling model for the recruiter assessment chat. */
export const MODEL_RECRUITER_ASSESSMENT_CHAT = "gemini-3.8-flash";

// Text-out models cannot draw, so the avatars come from OpenRouter's one free
// image model; one run renders the whole fixed set, which is committed to `public/`.
/** Image model that draws the pipeline role avatars; verify the slug against OpenRouter's catalogue. */
export const MODEL_PIPELINE_ROLE_AVATAR = "inclusionai/ming-image-0.1-design";

// A free endpoint may log prompts, so the backfill sends it pipeline names only.
/** Classifies pipelines the keyword guess could not place; verify the slug against OpenRouter's catalogue. */
export const MODEL_PIPELINE_ROLE_BACKFILL = "thinkingmachines/inkling:free";
