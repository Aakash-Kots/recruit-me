// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Any change to the record's parts or how they're filled bumps this; old
// records stay beside the new one for whatever cited them.
/** The shape version every session record is stamped with. */
export const SESSION_RECORD_VERSION = 1;

/** How often the session record build retries a failed step. */
export const SESSION_RECORD_BUILD_RETRIES = 3;
