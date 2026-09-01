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

/** How many times a structured call is retried when the response fails its schema. */
export const STRUCTURED_COMPLETION_MAX_ATTEMPTS = 3;
