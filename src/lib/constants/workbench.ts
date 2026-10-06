import type { LayoutStorage } from "react-resizable-panels";
import {
  AgentProviderKind,
  WorkbenchSandboxStatus,
  WorkingHabitKind,
} from "@/lib/enums/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The port the daemon listens on inside the sandbox; E2B forwards it publicly. */
export const WORKBENCH_DAEMON_PORT = 49_152;

/** How long a running sandbox may sit without activity before the cron pauses it. */
export const WORKBENCH_IDLE_PAUSE_MS = 15 * 60 * 1000;

/** How long a `creating` row may exist before an opener treats it as abandoned. */
export const WORKBENCH_SANDBOX_CREATE_TIMEOUT_MS = 2 * 60 * 1000;

// One hour is E2B's Hobby-plan ceiling for continuous runtime; the provider
// pauses rather than kills on expiry, and every open or resume refreshes it.
/** The provider-side auto-pause backstop for a sandbox, in milliseconds. */
export const WORKBENCH_SANDBOX_TIMEOUT_MS = 60 * 60 * 1000;

/** How often the shell re-asks for a sandbox that is still `creating`. */
export const WORKBENCH_OPEN_POLL_INTERVAL_MS = 2_000;

// `useDefaultLayout` reads `localStorage` eagerly, which does not exist while
// the shell is server-rendered; this defers every access to the browser.
/** Where the workbench shells remember their pane sizes. */
export const WORKBENCH_LAYOUT_STORAGE: LayoutStorage = {
  getItem: (key) =>
    typeof window === "undefined" ? null : window.localStorage.getItem(key),
  setItem: (key, value) => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(key, value);
  },
};

/** How often the daemon health probe retries while a sandbox is bootstrapping. */
export const WORKBENCH_HEALTH_POLL_INTERVAL_MS = 1_000;

/** The cron schedule of the idle-pause and terminal-sweep function. */
export const WORKBENCH_PAUSE_IDLE_CRON = "*/5 * * * *";

/** Retries for the idle-pause cron. */
export const WORKBENCH_PAUSE_IDLE_RETRIES = 3;

/** The statuses the partial unique index counts as one live sandbox. */
export const LIVE_SANDBOX_STATUSES: readonly WorkbenchSandboxStatus[] = [
  WorkbenchSandboxStatus.Creating,
  WorkbenchSandboxStatus.Running,
  WorkbenchSandboxStatus.Paused,
];

/** The envelope version every frame carries; bumped only on a breaking change. */
export const WORKBENCH_PROTOCOL_VERSION = 1;

// Short because it only guards the upgrade: once the socket is open the daemon
// trusts the connection's bound identity, and the client refreshes on reconnect.
/** How long a minted WebSocket access token stays valid. */
export const WORKBENCH_ACCESS_TOKEN_TTL_MS = 10 * 60 * 1000;

/** How many frames per channel the daemon keeps for `attach` replay. */
export const WORKBENCH_WS_RING_BUFFER_SIZE = 500;

/** How often the daemon sends a protocol ping. */
export const WORKBENCH_WS_PING_INTERVAL_MS = 30_000;

/** How long the daemon waits for a pong before closing the socket. */
export const WORKBENCH_WS_PONG_TIMEOUT_MS = 10_000;

/** The first reconnect delay, doubled each attempt. */
export const WORKBENCH_WS_RECONNECT_BASE_MS = 500;

/** The ceiling reconnect delay, before jitter. */
export const WORKBENCH_WS_RECONNECT_MAX_MS = 15_000;

/** How much random jitter is added to a reconnect delay, as a fraction of it. */
export const WORKBENCH_WS_RECONNECT_JITTER_RATIO = 0.25;

/** How often the daemon reports its liveness to Hono. */
export const WORKBENCH_DAEMON_HEARTBEAT_INTERVAL_MS = 60_000;

// A rejected upgrade reaches the browser as a bare error with no code, so the
// daemon upgrades first and closes with one of these from its open handler.
/** Access token missing, malformed, or expired; retry with a fresh one. */
export const WORKBENCH_WS_CLOSE_UNAUTHORIZED = 4401;

/** Token valid but for another sandbox or another user; never auto-retry. */
export const WORKBENCH_WS_CLOSE_FORBIDDEN = 4403;

/** The sandbox is no longer live; reopen it before reconnecting. */
export const WORKBENCH_WS_CLOSE_SANDBOX_GONE = 4404;

/** No pong inside the timeout; reconnect with backoff. */
export const WORKBENCH_WS_CLOSE_HEARTBEAT_TIMEOUT = 4408;

/** The path of the daemon's local socket, which never leaves the sandbox. */
export const WORKBENCH_DAEMON_SOCKET_PATH = "/home/user/.workbench/daemon.sock";

/** Where the daemon clones the assessment repository. */
export const WORKBENCH_REPO_PATH = "/home/user/repo";

// Never a DB row: the follow-up box has exactly this one worktree, built from the
// submitted commit, so the terminal, editor and diff channels have an id to key on.
/** The single worktree a follow-up sandbox checks the submitted commit out into. */
export const WORKBENCH_FOLLOW_UP_WORKTREE_ID = "follow-up";

/** The display name of a follow-up sandbox's one worktree. */
export const WORKBENCH_FOLLOW_UP_WORKTREE_NAME = "Follow-up";

/** The local branch a follow-up sandbox cuts at the submitted commit. */
export const WORKBENCH_FOLLOW_UP_BRANCH_NAME = "follow-up";

// No git remote helper answers this scheme, so every push from the box fails
// before a byte leaves it, whatever token the credential helper would have minted.
/** The push URL a follow-up sandbox's clone is configured with. */
export const WORKBENCH_FOLLOW_UP_PUSH_URL =
  "no-push://follow-up-edits-are-never-pushed";

/** The username git is handed beside an installation token. */
export const WORKBENCH_GIT_CREDENTIAL_USERNAME = "x-access-token";

// Read-only at GitHub as well as at the push URL: a follow-up box may fetch the
// submitted commit but must never be able to write to the frozen repository.
/** The installation-token permissions a follow-up sandbox's git is minted. */
export const WORKBENCH_FOLLOW_UP_GIT_PERMISSIONS: Record<string, string> = {
  contents: "read",
};

// Git resolves an unqualified helper name to `git-credential-<name>` on PATH,
// which is how the candidate's git reaches the daemon without holding a token.
/** The credential helper name written into the sandbox's global git config. */
export const WORKBENCH_GIT_CREDENTIAL_HELPER_NAME = "workbench";

// A paused or terminated sandbox has no live daemon, so a token that still
// hashes to its row is a token that outlived what it authenticated.
/** The sandbox statuses a daemon bearer token may authenticate against. */
export const DAEMON_AUTHENTICATED_SANDBOX_STATUSES: readonly WorkbenchSandboxStatus[] =
  [WorkbenchSandboxStatus.Creating, WorkbenchSandboxStatus.Running];

// One animation frame: shorter buys nothing the browser can paint, and a chatty
// build yields ~60 frames a second instead of thousands.
/** How long the daemon coalesces PTY output before publishing a frame. */
export const WORKBENCH_TERMINAL_COALESCE_MS = 16;

// The number that makes the existing 500-frame ring a byte bound: 500 × 8 KiB is
// ~4 MB per terminal channel, and at one frame per tick a ~512 KB/s ceiling.
/** The most characters one `output` frame carries. */
export const WORKBENCH_TERMINAL_OUTPUT_FRAME_MAX_CHARS = 8_192;

/** The most unsent PTY output the daemon holds before dropping the oldest. */
export const WORKBENCH_TERMINAL_PENDING_MAX_CHARS = 262_144;

// Roughly two seconds of buffered output: past it the browser is demonstrably
// not keeping up, and sending more only grows a queue it cannot drain.
/** How much unflushed socket data pauses a terminal channel's publishing. */
export const WORKBENCH_TERMINAL_BACKPRESSURE_MAX_BYTES = 1_048_576;

/** The most characters one `input` frame carries; the browser chunks below it. */
export const WORKBENCH_TERMINAL_INPUT_MAX_CHARS = 65_536;

/** How long a drag settles before the terminal refits and tells the daemon. */
export const WORKBENCH_TERMINAL_RESIZE_DEBOUNCE_MS = 80;

/** The largest terminal geometry accepted, so no hostile size reaches an ioctl. */
export const WORKBENCH_TERMINAL_MAX_DIMENSION = 1_000;

/** How many lines of scrollback each worktree's terminal keeps in the browser. */
export const WORKBENCH_TERMINAL_SCROLLBACK = 5_000;

// The single place a provider enum value becomes English, so every recruiter
// surface and later harness adapter humanizes provenance the same way.
/** The human-readable name for each coding agent a candidate can connect. */
export const AGENT_PROVIDER_LABELS: Record<AgentProviderKind, string> = {
  [AgentProviderKind.ClaudeCode]: "Claude Code",
  [AgentProviderKind.Copilot]: "Copilot",
};

/** The longest duration any session event payload may report. */
export const WORKBENCH_TELEMETRY_MAX_DURATION_MS = 24 * 60 * 60 * 1000;

/** The longest worktree-relative path a session event may carry. */
export const WORKBENCH_FILE_PATH_MAX_CHARS = 1_024;

/** The longest command line a terminal event keeps; emitters truncate to it. */
export const WORKBENCH_TERMINAL_COMMAND_MAX_CHARS = 2_000;

/** The most commit SHAs one `branch_pushed` event lists, newest first. */
export const WORKBENCH_BRANCH_PUSH_MAX_SHAS = 250;

/** Matches one full lowercase git object id. */
export const GIT_SHA_PATTERN = /^[0-9a-f]{40}$/;

/** The most events one telemetry batch may carry. */
export const WORKBENCH_TELEMETRY_MAX_BATCH_EVENTS = 200;

// Below this the offset is indistinguishable from network latency.
/** The smallest emitter clock skew the ingest service corrects for. */
export const WORKBENCH_TELEMETRY_SKEW_CORRECTION_MIN_MS = 2_000;

/** How often a telemetry queue re-checks whether a batch is due. */
export const WORKBENCH_TELEMETRY_TICK_INTERVAL_MS = 1_000;

/** The first telemetry retry delay, doubled each consecutive failure. */
export const WORKBENCH_TELEMETRY_RETRY_BASE_MS = 1_000;

/** The ceiling telemetry retry delay, before jitter. */
export const WORKBENCH_TELEMETRY_RETRY_MAX_MS = 60_000;

/** How much random jitter is added to a telemetry retry delay, as a fraction of it. */
export const WORKBENCH_TELEMETRY_RETRY_JITTER_RATIO = 0.25;

/** How many buffered daemon events trigger a flush. */
export const WORKBENCH_DAEMON_TELEMETRY_FLUSH_EVENT_COUNT = 50;

/** How long after its oldest unsent event the daemon flushes anyway. */
export const WORKBENCH_DAEMON_TELEMETRY_FLUSH_INTERVAL_MS = 5_000;

// Memory only: E2B's pause snapshots the process, so a paused backlog resumes
// intact, and the loss this does not cover is a crash during a Hono outage.
/** The most unsent events the daemon holds before dropping the oldest. */
export const WORKBENCH_DAEMON_TELEMETRY_BUFFER_MAX_EVENTS = 5_000;

/** How many buffered browser events trigger a flush. */
export const WORKBENCH_TELEMETRY_FLUSH_EVENT_COUNT = 25;

/** How long after its oldest unsent event the browser flushes anyway. */
export const WORKBENCH_TELEMETRY_FLUSH_INTERVAL_MS = 10_000;

/** The most unsent events a browser tab holds before dropping the oldest. */
export const WORKBENCH_TELEMETRY_QUEUE_MAX_EVENTS = 1_000;

// Under the 64 KiB browsers allow in flight across every keepalive request and
// beacon a page sends, with room for the envelope around the events.
/** The largest body one unload beacon may carry. */
export const WORKBENCH_TELEMETRY_BEACON_MAX_BYTES = 60_000;

/** How often a visible workbench reports that the candidate is still there. */
export const WORKBENCH_HEARTBEAT_INTERVAL_MS = 15_000;

/** How long without input before the candidate counts as idle. */
export const WORKBENCH_IDLE_THRESHOLD_MS = 60_000;

// Replaced wherever a candidate's own typing is recorded: pasting an API key
// into a terminal must not hand that key to the company reviewing the session.
/** Credential shapes scrubbed from recorded text before it leaves the sandbox. */
export const WORKBENCH_SECRET_PATTERNS: readonly RegExp[] = [
  /\bsk-ant-[A-Za-z0-9_-]{20,}/g,
  /\bgh[opsu]_[A-Za-z0-9]{20,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAuthorization:\s*Bearer\s+[^\s'"]+/gi,
];

/** What a scrubbed secret reads as. */
export const WORKBENCH_REDACTED_SECRET = "[redacted]";

/** The most tool-output characters a transcript row keeps; the daemon truncates to it. */
export const WORKBENCH_TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS = 16_000;

/** The longest derived session title, cut on a word boundary. */
export const WORKBENCH_SESSION_TITLE_MAX_CHARS = 40;

/** The title a session carries until its first prompt names it. */
export const WORKBENCH_DEFAULT_SESSION_TITLE = "New session";

// Above this the editor refuses the file outright rather than shipping megabytes
// over the socket; the agent and terminal still handle files the editor won't.
/** The largest file the editor will read for editing. */
export const WORKBENCH_READ_FILE_MAX_BYTES = 2 * 1024 * 1024;

/** How many head bytes the daemon sniffs for a NUL before calling a file binary. */
export const WORKBENCH_BINARY_SNIFF_BYTES = 8_192;

/** The most paths quick-open's flat index holds before it reports truncation. */
export const WORKBENCH_LIST_FILES_MAX = 10_000;

/** The most changed files one diff summary lists before it reports truncation. */
export const WORKBENCH_DIFF_MAX_FILES = 500;

/** How long the diff refresh coalesces its many triggers before it recomputes. */
export const WORKBENCH_DIFF_REFRESH_DEBOUNCE_MS = 400;

/** How long the fs watcher coalesces a batch of changes before it notifies. */
export const WORKBENCH_FS_WATCH_DEBOUNCE_MS = 300;

/** Lines of unchanged context the diff view keeps around each change before collapsing. */
export const WORKBENCH_DIFF_COLLAPSE_MARGIN = 3;

/** The daemon HTTP route the server reads a follow-up's final diff from before teardown. */
export const WORKBENCH_FINAL_DIFF_PATH = "/final-diff";

/** How long the server waits on the daemon to build a follow-up's final diff. */
export const WORKBENCH_FINAL_DIFF_TIMEOUT_MS = 30_000;

// Generous for hand edits made while talking through a submission; a patch past
// it is cut rather than refused, so the recruiter still sees the start of it.
/** The most bytes of patch a follow-up's final diff keeps. */
export const WORKBENCH_FOLLOW_UP_DIFF_MAX_BYTES = 5 * 1024 * 1024;

// Long enough for the close event's own capture step to have run, so the sweep
// only ever terminates a box whose diff was saved or can no longer be.
/** How long after a follow-up closes the sweep waits before terminating its box regardless. */
export const WORKBENCH_FOLLOW_UP_TEARDOWN_GRACE_MS = 15 * 60 * 1000;

// The daemon ignores the token's user for the final diff; only the sandbox and
// assessment are checked, so a server-initiated read names itself the actor.
/** The actor a server-minted, user-less workbench token is attributed to. */
export const WORKBENCH_SYSTEM_ACTOR_ID = "system";

/** The shortest dwell segment worth reporting; below it the candidate only glanced. */
export const WORKBENCH_DWELL_MIN_SEGMENT_MS = 1_000;

/** How often the dwell machine re-checks an open segment so a long read still reports. */
export const WORKBENCH_DWELL_TICK_INTERVAL_MS = 5_000;

// A heartbeat lands every WORKBENCH_HEARTBEAT_INTERVAL_MS; a gap past this many
// milliseconds means the tab was hidden or gone, so the span in between is not
// active time and is capped rather than summed.
/** The largest gap between heartbeats still counted as continuous active time. */
export const WORKBENCH_ACTIVE_HEARTBEAT_GAP_MS = 30_000;

/** The shortest post-turn diff dwell that counts as actually reviewing the change. */
export const WORKBENCH_REVIEW_MIN_DWELL_MS = 3_000;

// A single collapsed transcript or search line stays legible without spending a
// model's window or a sheet's width on one row, so every snippet is clipped to this.
/** The most characters of one collapsed activity snippet. */
export const ACTIVITY_SNIPPET_MAX_CHARS = 240;

/** Display copy for each working habit. */
export const WORKING_HABIT_LABELS: Record<WorkingHabitKind, string> = {
  [WorkingHabitKind.Steering]: "Steering",
  [WorkingHabitKind.Checking]: "Checking",
  [WorkingHabitKind.HandsOn]: "Hands-on",
  [WorkingHabitKind.Delegating]: "Delegating",
};

/** What each working habit measures, for the info tooltip on its card. */
export const WORKING_HABIT_DESCRIPTIONS: Record<WorkingHabitKind, string> = {
  [WorkingHabitKind.Steering]:
    "How they directed the agent: how often they prompted, planned first, or stopped it mid-turn.",
  [WorkingHabitKind.Checking]:
    "How they verified the agent's work: reading its diffs and running commands themselves.",
  [WorkingHabitKind.HandsOn]:
    "The changes they made themselves rather than through the agent.",
  [WorkingHabitKind.Delegating]:
    "How much work they handed to the agent, and how often a turn failed.",
};
