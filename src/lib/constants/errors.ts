// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A server action rejects outright when the connection drops, so there is no
// typed error message to show.
/** Shown when an awaited server action rejects instead of returning a result. */
export const ACTION_FALLBACK_ERROR_MESSAGE =
  "Something went wrong. Please try again.";
