// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The media type that marks a response as Server-Sent Events. */
export const EVENT_STREAM_CONTENT_TYPE = "text/event-stream";

/** How often an idle stream pings, so intermediaries do not reap the socket. */
export const EVENT_STREAM_HEARTBEAT_INTERVAL_MS = 15_000;

/** A comment frame: valid SSE that carries no event and every parser drops. */
export const EVENT_STREAM_HEARTBEAT_FRAME = ": ping\n\n";

// Deliberately says nothing. An unexpected throw carries provider text and
// stack detail, and the envelope has no way to tell which parts are safe.
/** What a subscriber is told when a stream dies for an unmodelled reason. */
export const EVENT_STREAM_FALLBACK_ERROR_MESSAGE = "The stream ended unexpectedly.";

// `no-transform` and `X-Accel-Buffering` are the two that actually matter: a
// buffering proxy will otherwise hold the whole stream and deliver it in one
// chunk, turning a live log into a slow blank page with nothing to debug.
/** Response headers a stream needs to survive the network between us and a tab. */
export const EVENT_STREAM_HEADERS: Record<string, string> = {
  "Content-Type": EVENT_STREAM_CONTENT_TYPE,
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};
