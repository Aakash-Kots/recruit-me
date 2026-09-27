// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The free plan's cap on one sleep or one event's future timestamp. A longer wait
// is split into hops no longer than this less the safety margin.
/** The longest a single Inngest sleep may last, in milliseconds. */
export const INNGEST_MAX_EVENT_DELAY_MS = 7 * 24 * 60 * 60 * 1000;

/** Headroom kept under the sleep cap, so a hop never lands on the limit itself, in milliseconds. */
export const INNGEST_EVENT_DELAY_SAFETY_MARGIN_MS = 60 * 60 * 1000;
