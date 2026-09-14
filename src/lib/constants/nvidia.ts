// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// NVIDIA's build endpoint is OpenAI-wire-compatible, so the one stage routed here
// reuses the OpenAI SDK rather than a second vendor SDK. No OpenRouter provider
// block, ZDR flag or `usage.include` — NVIDIA's endpoint knows none of them.
/** NVIDIA build (integrate.api.nvidia.com) OpenAI-compatible chat completions base URL. */
export const NVIDIA_OPENAI_BASE_URL = "https://integrate.api.nvidia.com/v1";

/** Wall time one NVIDIA request may take before the client gives up. */
export const NVIDIA_REQUEST_TIMEOUT_MS = 120_000;

/** Transport-level retries per NVIDIA request. */
export const NVIDIA_MAX_RETRIES = 1;
