import type { SimulationVoicePrice } from "@/lib/types/simulations";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////
// Every production stage routes its primary call to union-alpha; the per-stage
// MODEL_* constants below are the fallbacks tried when union-alpha errors or its
// endpoint cannot honour the request's params. The copilot is the one
// exception — it runs its own free-model chain, because union-alpha's tool-calling
// endpoint is rate-limited too heavily to lead an interactive turn. The open-weight
// field moves monthly, so model choice is a constant here — re-verify slugs against
// OpenRouter's API — a wrong one 404s.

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

/** Picking a label from a fixed list is easy work, so it sits on the flash tier. */
export const MODEL_CAPTURE_ANNOTATION = "z-ai/glm-5.3-flash";

/** Natively multimodal, so it also handles scanned PDFs. */
export const MODEL_RESUME_PARSE = "z-ai/glm-5.3-flash";

// Free while company context is under test: a multimodal free endpoint with
// structured outputs, sent with the free provider block since free endpoints log.
/** Transcribes scanned company PDFs to markdown; verify the slug against OpenRouter's catalogue. */
export const MODEL_COMPANY_DOCUMENT_TRANSCRIPTION =
  "dots-studio/dots-3-note-preview:free";

// Free for the same reason as transcription; one situating line per chunk needs
// no stronger model once quality matters either.
/** Writes the one-line context that situates each company document chunk. */
export const MODEL_COMPANY_CHUNK_CONTEXT =
  "dots-studio/dots-3-note-preview:free";

/** Small parse on the user-facing latency path. */
export const MODEL_QUERY_UNDERSTANDING = "z-ai/glm-5.3-flash";

// Called on the Gemini API directly, not OpenRouter: video needs the Files API,
// per-clip fps and media resolution. A wrong slug here fails every window. Flash-lite
// while testing: its own free-tier daily quota, and well under half 3.8 Flash's price.
/** Watches assessment screen recordings, window by window. */
export const MODEL_RECORDING_OBSERVATION = "gemini-3.5-flash-lite";

// Called on the Gemini API directly by a dev script only: the samples are rendered
// once into public/, never at request time.
/** Speaks the sample line each simulation caller voice plays in the picker and the speaker check. */
export const MODEL_SIMULATION_VOICE_SAMPLE = "gemini-3.1-flash-tts-preview";

// Called on the Gemini Live API directly, through the Hono call relay; a wrong slug
// fails every call at connect, so verify it against Google's model list.
/** The realtime voice model a simulation's caller speaks through. */
export const MODEL_SIMULATION_VOICE = "gemini-3.8-live";

// Live audio is billed per token by modality, which the flat key-proxy price table
// cannot express. List prices in nano-USD per token ($1 per million = 1000).
/** What the simulation voice model costs per token, by modality. */
export const SIMULATION_VOICE_PRICE: SimulationVoicePrice = {
  textInputNanoUsd: 500,
  audioInputNanoUsd: 3000,
  textOutputNanoUsd: 2000,
  audioOutputNanoUsd: 12_000,
};

/** Suggestion quality is the product of the revise upsell; one call per click. */
export const MODEL_RESUME_ANALYSIS = "moonshotai/kimi-k3";

// Judging a diff against a rubric with verbatim citations is the adjudicator's
// work again, so it starts on the same tier until the eval bake-off says otherwise.
/** Fallback for every assessment eval judge; verify the slug against OpenRouter's catalogue. */
export const MODEL_ASSESSMENT_EVAL = "deepseek/deepseek-v4-pro-0813";

// The free qwen endpoint 429'd mid-review; a paid model also keeps the proxy's ZDR
// provider block, so a real candidate's code is never logged by the endpoint.
/** The agentic code reviewer's model, sent through the eval model proxy; verify the slug against OpenRouter's catalogue. */
export const MODEL_CODE_REVIEW = "deepseek/deepseek-v4-pro-0813";

// Benchmarked on a live streamed tool loop: fastest to first token, narrates before
// each tool batch, and cites every key; the fallbacks absorb a vanished stealth slug.
/** Lead tool-calling model for the workspace copilot, via OpenRouter. */
export const MODEL_COPILOT = "stealth/space-bunny-alpha";

// Ordered by how well each held up under a burst: dots narrates between tools like
// the lead; nemotron never 429'd but writes no prose until its final answer.
/** Free models OpenRouter falls through to when the copilot's lead model 429s or errors. */
export const MODEL_COPILOT_FALLBACKS = [
  "dots-studio/dots-3-note-preview:free",
  "nvidia/nemotron-3-super-120b-a12b:free",
] as const;

// Text-out models cannot draw, so the avatars come from OpenRouter's one free
// image model; one run renders the whole fixed set, which is committed to `public/`.
/** Image model that draws the role category avatars; verify the slug against OpenRouter's catalogue. */
export const MODEL_ROLE_AVATAR = "inclusionai/ming-image-0.1-design";

// A free endpoint may log prompts, so the backfill sends it role names only.
/** Classifies roles the keyword guess could not place; verify the slug against OpenRouter's catalogue. */
export const MODEL_ROLE_CATEGORY_BACKFILL = "thinkingmachines/inkling:free";
