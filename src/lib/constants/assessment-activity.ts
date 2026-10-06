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

/** How often a visible candidate page re-reads while its activity stream is down. */
export const ASSESSMENT_ACTIVITY_POLL_INTERVAL_MS = 10_000;

// Publishing is best-effort, so a lost signal stays wrong for at most this long.
/** How often a visible candidate page re-reads even while its stream is open. */
export const ASSESSMENT_ACTIVITY_SAFETY_REFRESH_MS = 60_000;

/** First reconnect delay after the activity stream drops. */
export const ASSESSMENT_ACTIVITY_RECONNECT_BASE_MS = 1_000;

/** Ceiling the activity stream's doubling reconnect delay stops at. */
export const ASSESSMENT_ACTIVITY_RECONNECT_MAX_MS = 30_000;

/** Fraction of a reconnect delay added at random, so woken tabs spread out. */
export const ASSESSMENT_ACTIVITY_RECONNECT_JITTER_RATIO = 0.25;

// Shared with the client, which stops reconnecting on it instead of backing off.
/** Error code for minting a stream on an assessment that is no longer in progress. */
export const ASSESSMENT_ACTIVITY_STREAM_UNAVAILABLE_CODE =
  "ASSESSMENT_ACTIVITY_STREAM_UNAVAILABLE";
