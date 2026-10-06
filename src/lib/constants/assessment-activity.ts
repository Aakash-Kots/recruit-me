// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Prefix of the pub/sub channel an assessment's activity signals travel on. */
export const ASSESSMENT_ACTIVITY_SIGNAL_CHANNEL_PREFIX = "assessment-activity:";

// A Claude turn fires a hook per tool call, and each frame costs the page a full
// re-read, so bursts inside this window collapse into one trailing frame.
/** Minimum gap between two `changed` frames on one stream. */
export const ASSESSMENT_ACTIVITY_COALESCE_MS = 2_000;

/** Audience claim that keeps any other HMAC token from opening an activity stream. */
export const ASSESSMENT_ACTIVITY_STREAM_TOKEN_AUDIENCE =
  "assessment-activity-stream";

// Only gates opening a stream; an open stream outlives it, and every reconnect
// mints a fresh one.
/** How long a minted activity stream token can open a stream. */
export const ASSESSMENT_ACTIVITY_STREAM_TOKEN_TTL_MS = 15 * 60 * 1000;

/** Stream opens allowed per assessment per minute, before any database read. */
export const ASSESSMENT_ACTIVITY_STREAM_CONNECTS_PER_MINUTE = 20;

/** Window the stream open limit counts over, in seconds. */
export const ASSESSMENT_ACTIVITY_STREAM_CONNECTS_WINDOW_SECONDS = 60;

/** Where the Hono activity stream routes are mounted. */
export const ASSESSMENT_ACTIVITY_STREAM_ROUTE_PREFIX = "/api/assessments";
