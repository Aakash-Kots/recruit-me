// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Wire version stamped on every chat frame, bumped on any breaking frame change. */
export const RECRUITER_CHAT_PROTOCOL_VERSION = 1;

// A hard ceiling on model requests in one turn, so a tool loop cannot run forever;
// the last allowed request drops tools so the model must answer with what it has.
/** Most model requests one chat turn may make before it must answer. */
export const RECRUITER_CHAT_MAX_TOOL_TURNS = 8;

/** Serialised tool results longer than this are truncated with a note. */
export const RECRUITER_CHAT_TOOL_RESULT_MAX_CHARS = 12_000;

/** Longest user message the composer and socket accept. */
export const RECRUITER_CHAT_MESSAGE_MAX_CHARS = 4_000;

/** Model requests one organization may make in a rolling hour before turns are refused. */
export const RECRUITER_CHAT_RATE_LIMIT = 60;

/** Wall time a single model request may take before it is abandoned. */
export const RECRUITER_CHAT_TIMEOUT_MS = 60_000;

// The client resets this on every server frame, so it fires only when a turn goes
// wholly silent. Sized above the two-attempt provider budget (primary then fallback)
// so a slow-but-live turn that emits its own failure frame is never pre-empted.
/** Longest a client turn may go without any server frame before it self-fails. */
export const RECRUITER_CHAT_TURN_WATCHDOG_MS = RECRUITER_CHAT_TIMEOUT_MS * 2 + 30_000;

/** Most transcript rows `get_transcript_window` returns in one call. */
export const RECRUITER_CHAT_TRANSCRIPT_WINDOW_MAX_ROWS = 60;

/** Most evidence keys `resolve_evidence` accepts in one call. */
export const RECRUITER_CHAT_RESOLVE_EVIDENCE_MAX_KEYS = 20;

/** Default and ceiling page sizes for the cursor-paged list tools. */
export const RECRUITER_CHAT_LIST_LIMIT_DEFAULT = 20;
export const RECRUITER_CHAT_LIST_LIMIT_MAX = 50;

/** Default and ceiling result counts for `search_activity`. */
export const RECRUITER_CHAT_SEARCH_LIMIT_DEFAULT = 20;
export const RECRUITER_CHAT_SEARCH_LIMIT_MAX = 50;

/** Longest search query `search_activity` accepts. */
export const RECRUITER_CHAT_SEARCH_QUERY_MAX_CHARS = 200;

/** How long a minted socket access token stays valid. */
export const RECRUITER_CHAT_ACCESS_TOKEN_TTL_MS = 10 * 60 * 1_000;

/** How often the socket sends a liveness ping. */
export const RECRUITER_CHAT_WS_PING_INTERVAL_MS = 30_000;

/** How long a socket may go without a pong before it is dropped. */
export const RECRUITER_CHAT_WS_PONG_TIMEOUT_MS = 10_000;

/** Recent server frames kept per thread so a reconnecting tab can replay a live turn. */
export const RECRUITER_CHAT_REPLAY_RING_SIZE = 256;

/** The socket path on the Hono server the client connects to. */
export const RECRUITER_CHAT_WS_PATH = "/api/assessments/chat/ws";

/** First reconnect backoff; doubles each attempt up to the ceiling. */
export const RECRUITER_CHAT_WS_RECONNECT_BASE_MS = 500;

/** The reconnect backoff ceiling, so a long outage still retries steadily. */
export const RECRUITER_CHAT_WS_RECONNECT_MAX_MS = 15_000;

/** Extra fraction of the backoff added at random so tabs do not reconnect in lockstep. */
export const RECRUITER_CHAT_WS_RECONNECT_JITTER_RATIO = 0.25;

// A thread created before its first message has no prose to title it; the socket
// renames it from the first `user_message` while this stands in the switcher.
/** The placeholder title a thread carries until its first message names it. */
export const RECRUITER_CHAT_DEFAULT_THREAD_TITLE = "New chat";

// Static, shown above the composer only when a thread is empty; they seed the kind
// of specific, record-grounded question the assistant answers best.
/** The starter questions offered on an empty chat thread. */
export const RECRUITER_CHAT_STARTER_QUESTIONS = [
  "What did they build first, and in what order?",
  "How did they use the agent versus writing code themselves?",
  "Where did they change approach, and why?",
  "What does the human review say?",
] as const;
