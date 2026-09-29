import { OpenRouterPdfEngine } from "@/lib/enums/ai";
import type { OpenRouterPlugin } from "@/lib/types/ai";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** OpenRouter's OpenAI-compatible API root, shared by the SDK client and the eval model proxy. */
export const OPENROUTER_API_BASE_URL = "https://openrouter.ai/api/v1";

/** Applied to every OpenRouter call. Never construct a provider block inline. */
export const OPENROUTER_PROVIDER_PREFERENCES = {
  // Routes past endpoints that ignore response_format, which would silently
  // turn our JSON schemas into suggestions.
  require_parameters: true,
  // This pipeline transmits resumes — names, addresses, employment history.
  // Neither of these is optional hygiene.
  data_collection: "deny",
  zdr: true,
  // Blocks silently receiving a low-bit build whose quality differs from
  // whatever was benchmarked.
  quantizations: ["bf16", "fp16", "fp8"],
} as const;

// Free endpoints log prompts, so the ZDR block above routes past every one of
// them. Only a stage whose input carries no candidate data may send this instead.
/** Provider block for free-tier models: the parameter and quantization guards without ZDR. */
export const OPENROUTER_FREE_PROVIDER_PREFERENCES = {
  require_parameters: true,
  quantizations: OPENROUTER_PROVIDER_PREFERENCES.quantizations,
} as const;

// OpenRouter's suffix for a model's free variant, which is served by free endpoints only.
/** Marks a model slug as free-tier. */
export const OPENROUTER_FREE_MODEL_SUFFIX = ":free";

// Most free endpoints serve fp4 or report no quantization, so the quantization
// guard above would route the code reviewer's free model to nothing. Free
// endpoints log prompts, so this is for test repos only.
/** Provider block for a free eval model under test: the parameter guard alone. */
export const OPENROUTER_FREE_EVAL_PROVIDER_PREFERENCES = {
  require_parameters: true,
} as const;

// The decision endpoint takes no generation parameters and its one provider
// reports no quantization, so the chat block above would route to nothing.
// Privacy is the part that still applies, and it is not optional here either.
/** Applied to every System One call, in place of the chat provider block. */
export const OPENROUTER_SYSTEM_ONE_PROVIDER_PREFERENCES = {
  data_collection: "deny",
  zdr: true,
} as const;

/** OpenRouter's System One decision endpoint, relative to the client's base URL. */
export const OPENROUTER_SYSTEM_ONE_PATH = "/systemone";

// Decisions return in well under a second, and every caller has a language model
// to fall through to, so a stalled one should fail fast rather than hold a batch.
/** Wall time one System One request may take before the client gives up. */
export const OPENROUTER_SYSTEM_ONE_TIMEOUT_MS = 15_000;

// OpenRouter bills in credits, one credit to the dollar. Stored as nano-USD
// because a float cannot be summed as money.
/** Nano-USD per OpenRouter credit, the ledger's unit of cost. */
export const OPENROUTER_NANO_USD_PER_CREDIT = 1_000_000_000;

// Public and unauthenticated, and the same response carries pricing, so checking
// that a slug is live and costing a run out are one request.
/** OpenRouter's model catalogue. */
export const OPENROUTER_MODELS_URL = "https://openrouter.ai/api/v1/models";

/** How many times a structured call is retried when the response fails its schema. */
export const STRUCTURED_COMPLETION_MAX_ATTEMPTS = 3;

// The SDK defaults to ten minutes and retries timeouts, so one stalled request
// can hold a caller for half an hour without ever failing. This ceiling suits
// the background stages; anything a person waits on passes a shorter one.
/** Wall time one OpenRouter request may take before the client gives up. */
export const OPENROUTER_REQUEST_TIMEOUT_MS = 120_000;

// One rather than the SDK's two: a retry re-pays for the whole completion, and
// the provider block above is narrow enough that a stall is usually a busy
// endpoint rather than a blip a third attempt would get past.
/** Transport-level retries per OpenRouter request. */
export const OPENROUTER_MAX_RETRIES = 1;

// The native engine is the point of choosing a multimodal model: it reads the
// rendered page itself, so there is no per-page OCR line on the bill.
/** Sends an attached PDF to the model's own reader. */
export const OPENROUTER_PDF_PLUGINS: readonly OpenRouterPlugin[] = [
  { id: "file-parser", pdf: { engine: OpenRouterPdfEngine.Native } },
];
