import { OpenRouterPdfEngine } from "@/lib/enums/ai";
import type { OpenRouterPlugin } from "@/lib/types/ai";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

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
