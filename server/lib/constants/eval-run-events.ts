// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Fifty events of a few hundred bytes each, with room to spare.
/** The largest progress-event batch the ingest route accepts. */
export const EVAL_RUN_EVENTS_BODY_LIMIT_BYTES = 64 * 1024;

/** Progress-event batches one eval run may post per window. */
export const EVAL_RUN_EVENTS_RATE_LIMIT = 60;

/** The progress-event ingest's rate-limit window, in seconds. */
export const EVAL_RUN_EVENTS_RATE_LIMIT_WINDOW_SECONDS = 60;
