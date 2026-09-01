// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////
// Per-stage model IDs. The open-weight field moves monthly, so model choice is a
// constant here. Re-verify slugs against OpenRouter's API — a wrong one 404s.

/** Claim decomposition quality gates every downstream verdict. */
export const MODEL_CLAIM_EXTRACTION = "moonshotai/kimi-k3";

/** Adjudication is the product; this is the pipeline's largest cost line. */
export const MODEL_CLAIM_ADJUDICATION = "moonshotai/kimi-k3";

/** High volume, but summary quality feeds the embedding. */
export const MODEL_COMMIT_SUMMARY = "z-ai/glm-5.3-flash";

/** Natively multimodal, so it also handles scanned PDFs. */
export const MODEL_RESUME_PARSE = "z-ai/glm-5.3-flash";

/** Small parse on the user-facing latency path. */
export const MODEL_QUERY_UNDERSTANDING = "z-ai/glm-5.3-flash";

/** Summarizes data that has already been computed. */
export const MODEL_RESULT_SYNTHESIS = "z-ai/glm-5.3-flash";
