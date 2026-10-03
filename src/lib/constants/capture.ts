// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Matches the old ingest gate, so a hook still in flight at submit is kept.
/** How long after a capture scope ends its streams still accept events. */
export const CAPTURE_LATE_GRACE_MS = 15 * 60 * 1000;

/** The longest string any capture payload stores inline, after redaction. */
export const CAPTURE_PAYLOAD_STRING_MAX_CHARS = 2_000;

// Matches the prompt cap, so a closing reply keeps as much as the prompt that asked for it.
/** The longest assistant message a capture payload stores, after redaction. */
export const CAPTURE_MESSAGE_TEXT_MAX_CHARS = 32_000;

/** The bucket folder capture blobs are stored under, one subfolder per scope. */
export const CAPTURE_STORAGE_PREFIX = "capture";

// Fixed so a stream's id is the same in every process that derives it.
/** The uuidv5 namespace that turns a scope, source and source key into a stable stream id. */
export const CAPTURE_STREAM_NAMESPACE = "4c545dde-8f48-4280-8ca5-1e8ca5d33258";

// Distinct from the stream namespace, so an event id can never equal a stream id.
/** The uuidv5 namespace that turns a stream and seq into a stable event id. */
export const CAPTURE_EVENT_NAMESPACE = "0e25a00a-7805-4586-adbb-462244cdb42e";

/** The payload shape version every agent hook capture event is written with. */
export const CAPTURE_HOOK_PAYLOAD_VERSION = 1;

/** The payload shape version every snapshot window capture event is written with. */
export const CAPTURE_SNAPSHOT_PAYLOAD_VERSION = 1;

// Half an hour after the recording sweep, so the two never contend for Storage.
/** When the orphaned capture blob sweep runs. */
export const CAPTURE_BLOB_SWEEP_CRON = "30 3 * * *";

/** How many times the capture blob sweep retries a failed step before giving up. */
export const CAPTURE_BLOB_SWEEP_RETRIES = 3;

// A backlog drains over successive nights rather than in one unbounded run.
/** Most orphaned scope folders one capture blob sweep deletes. */
export const CAPTURE_BLOB_SWEEP_BATCH_SIZE = 50;

/** How many capture events the org events page shows per page. */
export const CAPTURE_EVENT_PAGE_SIZE = 100;

// An ISO instant and an event id joined by an underscore, which neither contains.
/** The shape of an events page cursor in its URL. */
export const CAPTURE_EVENT_CURSOR_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z_[0-9a-f-]{36}$/;
