import { ClaudeHookEventName } from "@/lib/enums/harness";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Short-lived because it only has to survive the candidate pasting the copied
// command into a terminal.
/** How long a minted agentic-profile setup token stays valid. */
export const AGENTIC_SETUP_TOKEN_TTL_MS = 10 * 60 * 1000;

// Distinct from the `v1.` HMAC tokens and greppable in a leaked log.
/** The prefix every agentic-profile device token starts with. */
export const AGENTIC_DEVICE_TOKEN_PREFIX = "rmp_";

/** How many random bytes follow the prefix in a device token. */
export const AGENTIC_DEVICE_TOKEN_BYTES = 32;

// A hook fires on every Stop, so writing the timestamp on each request would
// cost a write per turn for a list that only needs minute-level freshness.
/** How stale a device's `last_seen_at` may get before an authenticated request refreshes it. */
export const AGENTIC_DEVICE_LAST_SEEN_THROTTLE_MS = 5 * 60 * 1000;

// The same budget as a harness assessment; a backfill paces itself under it.
/** Authenticated agentic-capture requests accepted per device per minute. */
export const AGENTIC_CAPTURE_RATE_LIMIT_PER_MINUTE = 600;

/** Setup-token exchanges accepted per client address per minute. */
export const AGENTIC_SETUP_EXCHANGE_RATE_LIMIT_PER_MINUTE = 10;

/** The longest hostname a device may report; it is display-only. */
export const AGENTIC_DEVICE_HOSTNAME_MAX_LENGTH = 255;

/** The longest platform name a device may report, such as `darwin`. */
export const AGENTIC_DEVICE_PLATFORM_MAX_LENGTH = 32;

/** The longest CLI version string a device may report. */
export const AGENTIC_CLI_VERSION_MAX_LENGTH = 64;

/** The header the CLI reports its own version in on every authenticated request. */
export const AGENTIC_CLI_VERSION_HEADER = "X-Kismet-Cli-Version";

/** The Storage folder every candidate's condensed transcripts live under. */
export const AGENTIC_TRANSCRIPT_STORAGE_PREFIX = "agentic-transcripts";

// Wide enough for a terabyte-sized transcript, and zero-padded so listing a
// session's objects by name returns them in byte order.
/** The digits a range's source offset is zero-padded to in its storage key. */
export const AGENTIC_TRANSCRIPT_OFFSET_PAD_WIDTH = 12;

/** The CLI command the candidate page prints, before the setup token and origin. */
export const AGENTIC_CONNECT_COMMAND = "npx @kismet/cli profile connect";

// The page's consent columns; the CLI README repeats them word for word.
/** What leaves the candidate's machine once a device is connected. */
export const AGENTIC_COLLECTED_ITEMS: readonly string[] = [
  "Your prompts, with secrets redacted",
  "The agent's replies (long ones shortened)",
  "Which tools ran, file paths, shell commands (redacted, capped)",
  "Token usage, model, Claude Code version",
  "Claude Code's own title for each session",
  "Project name and git remote",
];

/** What the CLI drops on the candidate's machine before anything is uploaded. */
export const AGENTIC_NEVER_COLLECTED_ITEMS: readonly string[] = [
  "Command output and tool results",
  "File contents and code edits (only line counts)",
  "Images you paste",
  "The model's private reasoning text",
  "Your CLAUDE.md and other injected context",
];

/** The word the candidate types to confirm deleting everything captured. */
export const AGENTIC_DELETE_ALL_CONFIRMATION = "delete";

/** The content type every stored transcript range is uploaded with: one condensed record per line. */
export const AGENTIC_TRANSCRIPT_CONTENT_TYPE = "application/x-ndjson";

/** The condensed transcript format every record is written in; bumped when a record's shape changes. */
export const AGENTIC_CONDENSED_FORMAT_VERSION = 1;

// Pasted logs and code make some prompts huge; the cap bounds a record without
// cutting anything typed by hand.
/** The most characters of one prompt a condensed record keeps. */
export const AGENTIC_PROMPT_TEXT_MAX_CHARS = 20_000;

// Final replies are sometimes long plans, which are signal, so the cap is generous.
/** The most characters of one assistant text block a condensed record keeps. */
export const AGENTIC_ASSISTANT_TEXT_MAX_CHARS = 8_000;

// A heredoc can inline a whole file into one command; 2,000 keeps ordinary ones whole.
/** The most characters of one Bash command a condensed record keeps. */
export const AGENTIC_BASH_COMMAND_MAX_CHARS = 2_000;

/** The most characters of a Bash description or search pattern a condensed record keeps. */
export const AGENTIC_TOOL_TEXT_MAX_CHARS = 2_000;

/** The most characters of Claude Code's session title a condensed record keeps. */
export const AGENTIC_SESSION_TITLE_MAX_CHARS = 200;

/** The most characters of a path a condensed record keeps. */
export const AGENTIC_RECORD_PATH_MAX_CHARS = 1_024;

// Ids, model names, versions, branches, error codes: every short string a record
// carries is bounded so no field can smuggle tool output past the schema.
/** The most characters of any short identifier or label in a condensed record. */
export const AGENTIC_RECORD_LABEL_MAX_CHARS = 256;

/** The most input keys a condensed record lists for an unclassified tool call. */
export const AGENTIC_TOOL_INPUT_SHAPE_MAX_KEYS = 64;

// A backfill range is at most 5 MB of source, which condenses to far less; the
// limit applies after decompression, since the CLI sends ranges gzipped.
/** The largest condensed range body the ingest route accepts, decompressed. */
export const AGENTIC_RANGE_BODY_LIMIT_BYTES = 4 * 1024 * 1024;

/** The most transcript bytes the CLI reads for one range. */
export const AGENTIC_RANGE_READ_CAP_BYTES = 5 * 1024 * 1024;

// A pasted image is base64 on one transcript line; past this the CLI skips the
// line rather than buffer it, so the offset can never stick.
/** The longest single transcript line the CLI reads whole to condense it. */
export const AGENTIC_MAX_LINE_BYTES = 64 * 1024 * 1024;

/** The longest project key, display name or git remote a device may announce. */
export const AGENTIC_PROJECT_FIELD_MAX_CHARS = 512;

// Claude Code deletes transcripts after 30 days by default; a year keeps a
// pending project's history on disk while the candidate decides.
/** The `cleanupPeriodDays` `kismet profile connect` offers to set. */
export const AGENTIC_CLEANUP_PERIOD_DAYS = 365;

// Followed by the SHA-256 of the repo root, so the root itself never leaves the machine.
/** The project-key prefix for a repository with no git remote. */
export const AGENTIC_LOCAL_PROJECT_KEY_PREFIX = "local:";

// A hook runs after every turn, so it spends at most this long uploading and
// leaves the rest to the next hook or `kismet profile sync`.
/** How long one `kismet profile hook` run may spend announcing and uploading. */
export const AGENTIC_HOOK_TIME_BUDGET_MS = 8_000;

// Well past the budget, because `npx` resolves the package before the budget's
// clock starts; the hooks are async, so the timeout never blocks a turn.
/** The `timeout` each profile hook entry declares in the Claude Code user settings. */
export const AGENTIC_HOOK_TIMEOUT_SECONDS = 30;

// A sync holds the lock one range at a time; a hook that can't get it quickly
// leaves the work to the next hook rather than queue behind the sync.
/** How long a hook waits for the profile lock before deferring its upload. */
export const AGENTIC_HOOK_LOCK_WAIT_MS = 2_000;

// Pinned to the major version so a breaking release can't break capture
// silently. The exact string is the entry's identity for re-runs and removal.
/** The command the published CLI writes into the Claude Code user settings for live capture. */
export const AGENTIC_HOOK_COMMAND = "npx -y @kismet/cli@0 profile hook";

/** The Claude Code events `kismet profile connect` registers the profile hook for. */
export const AGENTIC_HOOK_EVENTS: readonly ClaudeHookEventName[] = [
  ClaudeHookEventName.Stop,
  ClaudeHookEventName.SubagentStop,
  ClaudeHookEventName.SessionEnd,
];
