import { CodeChangeStatus, VerificationCategory } from "@/lib/enums/capture";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Matches the old ingest gate, so a hook still in flight at submit is kept.
/** How long after a capture scope ends its streams still accept events. */
export const CAPTURE_LATE_GRACE_MS = 15 * 60 * 1000;

// A proposal, refusal or failure never reached the file.
/** The code change statuses whose lines landed in the working tree. */
export const CAPTURE_LANDED_CODE_CHANGE_STATUSES: ReadonlySet<CodeChangeStatus> =
  new Set([CodeChangeStatus.Applied, CodeChangeStatus.Modified]);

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

/** What a hook capture event's seq ends with when the route refused the hook. */
export const CAPTURE_BLOCKED_SEQ_SUFFIX = ":blocked";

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

// Any change to a projection rule, an L1 column or an id derivation bumps this,
// and ships with a replay.
/** The version of the L1 projector every row and watermark is stamped with. */
export const CAPTURE_PROJECTOR_VERSION = 1;

// One namespace per L1 table, fixed so a row's id is the same in every run.
/** The uuidv5 namespace for `agent_session` ids. */
export const CAPTURE_AGENT_SESSION_NAMESPACE =
  "2f272325-55fc-48a8-b360-f67a5258f5d0";

/** The uuidv5 namespace for `agent_turn` ids. */
export const CAPTURE_AGENT_TURN_NAMESPACE =
  "3dc995c9-7b75-4232-80a0-19174db9ebb2";

/** The uuidv5 namespace for `agent_span` ids. */
export const CAPTURE_AGENT_SPAN_NAMESPACE =
  "21e5d365-2427-49cf-9337-926dedccf540";

/** The uuidv5 namespace for `code_change` ids. */
export const CAPTURE_CODE_CHANGE_NAMESPACE =
  "4c90cf18-1a89-4865-8f46-d3fc5269fdbd";

/** The uuidv5 namespace for `commit` ids. */
export const CAPTURE_COMMIT_NAMESPACE = "2b3d5cb0-fff8-40e2-a33e-001bbcc46c52";

/** The uuidv5 namespace for `media_coverage` ids. */
export const CAPTURE_MEDIA_COVERAGE_NAMESPACE =
  "719a2a35-51af-41a2-ac87-41cb123a021d";

/** The uuidv5 namespace for live `capture_annotation` ids. */
export const CAPTURE_ANNOTATION_NAMESPACE =
  "a83d6045-d505-4bb1-a66b-644e86ece5ef";

// A burst of hooks projects once; the max wait keeps a busy session from
// postponing projection until the candidate pauses.
/** How long the projector waits for a scope's events to settle before running. */
export const CAPTURE_PROJECTION_DEBOUNCE = "10s";

/** The longest a scope's projection waits under constant activity. */
export const CAPTURE_PROJECTION_MAX_WAIT = "1m";

/** How many times a failed projection run retries; the next event retries too. */
export const CAPTURE_PROJECTION_RETRIES = 3;

// Bounds a replay's fan-out so it never floods the database.
/** How many scopes project at once across the whole app. */
export const CAPTURE_PROJECTION_GLOBAL_CONCURRENCY = 10;

/** Most rows one projection insert or update statement writes. */
export const CAPTURE_PROJECTION_WRITE_BATCH_SIZE = 500;

/** How close two identical keyless hooks on one stream must be to project as one. */
export const CAPTURE_KEYLESS_DEDUP_WINDOW_MS = 1_000;

/** The longest a permission prompt waits for the outcome it gated. */
export const CAPTURE_PERMISSION_PAIR_WINDOW_MS = 600_000;

/** How far apart an edit's permission prompt and its outcome may be on the same path. */
export const CAPTURE_PERMISSION_PATH_SKEW_MS = 5_000;

/** How much of a check's output its span keeps, from the end. */
export const CAPTURE_OUTPUT_TAIL_CHARS = 1_000;

/** The prefix Claude Code gives every MCP server's tool names. */
export const CAPTURE_MCP_TOOL_PREFIX = "mcp__";

// A deterministic cap, unlike a timeout: the same edit always diffs the same way.
/** The most edits a projected edit diff explores before its content counts as unknown. */
export const CAPTURE_EDIT_DIFF_MAX_EDIT_LENGTH = 5_000;

// Matched against a command segment's program, or a runner's script name.
/** Which check each program or script name runs. */
export const CAPTURE_VERIFICATION_PROGRAMS: Readonly<
  Record<string, VerificationCategory>
> = {
  test: VerificationCategory.Test,
  tests: VerificationCategory.Test,
  vitest: VerificationCategory.Test,
  jest: VerificationCategory.Test,
  pytest: VerificationCategory.Test,
  mocha: VerificationCategory.Test,
  // A combined check script runs the tests.
  check: VerificationCategory.Test,
  build: VerificationCategory.Build,
  lint: VerificationCategory.Lint,
  eslint: VerificationCategory.Lint,
  biome: VerificationCategory.Lint,
  vet: VerificationCategory.Lint,
  clippy: VerificationCategory.Lint,
  tsc: VerificationCategory.Typecheck,
  typecheck: VerificationCategory.Typecheck,
};

/** The Redis key prefix capture blob bodies are cached under. */
export const CAPTURE_BLOB_CACHE_PREFIX = "capture-blob";

// A blob never changes once written, so the TTL only bounds memory.
/** How long a capture blob body stays cached. */
export const CAPTURE_BLOB_CACHE_TTL_SECONDS = 24 * 60 * 60;

/** How many capture blobs one projection downloads at once. */
export const CAPTURE_BLOB_FETCH_CONCURRENCY = 8;

/** How many stale scopes one replay page lists. */
export const CAPTURE_REPLAY_PAGE_SIZE = 500;
