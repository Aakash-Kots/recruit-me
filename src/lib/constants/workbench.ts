import {
  AgentProviderKind,
  AssessmentSessionEventKind,
  ReasoningEdgeKind,
  ReasoningStepFamily,
  ReasoningStepKind,
  SessionEventSource,
  WorkbenchSandboxStatus,
  WorkingHabitKind,
} from "@/lib/enums/workbench";
import type { PromptQualityDimensionKey } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The port the daemon listens on inside the sandbox; E2B forwards it publicly. */
export const WORKBENCH_DAEMON_PORT = 49_152;

/** How often the daemon rescans `/proc` for listening dev-server ports. */
export const WORKBENCH_PREVIEW_PORT_SCAN_INTERVAL_MS = 2_000;

// A dev server restarting on a config change reappears within a scan or two, so
// a port is only reported closed after this many consecutive absent scans.
/** How many consecutive scans without a port before the watcher reports it closed. */
export const WORKBENCH_PREVIEW_PORT_CLOSE_SCANS = 2;

// The daemon's own port and E2B's envd, which listen in every sandbox and are
// never a candidate's app; widen if the spike finds more always-on listeners.
/** Ports the preview watcher never reports, since nothing a candidate started listens there. */
export const WORKBENCH_PREVIEW_RESERVED_PORTS: readonly number[] = [
  WORKBENCH_DAEMON_PORT,
  49_983,
];

/** The token the preview origin template carries where a port is substituted. */
export const WORKBENCH_PREVIEW_PORT_PLACEHOLDER = "{port}";

/** E2B's forwarding domain, the tail of every public sandbox host `getHost` builds. */
export const WORKBENCH_PREVIEW_FORWARDING_DOMAIN = "e2b.app";

// Vite rejects a `Host` it does not recognise, and the forwarded host is a
// per-port subdomain, so the whole domain is trusted rather than one host.
/** The wildcard suffix a candidate's Vite server must allow so its preview loads. */
export const WORKBENCH_PREVIEW_ALLOWED_HOST_SUFFIX = `.${WORKBENCH_PREVIEW_FORWARDING_DOMAIN}`;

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

/** The default worktree every workbench assessment starts with. */
export const WORKBENCH_DEFAULT_WORKTREE_NAME = "Main";
export const WORKBENCH_DEFAULT_WORKTREE_SLUG = "main";

/** Where the daemon materializes every non-default worktree, one directory per slug. */
export const WORKBENCH_WORKTREES_DIR = "/home/user/worktrees";

/** The most active worktrees one assessment may hold at once, the default included. */
export const WORKBENCH_MAX_WORKTREES = 8;

/** The longest a worktree's derived slug may be, before the uniqueness suffix. */
export const WORKBENCH_WORKTREE_SLUG_MAX_CHARS = 40;

/** The longest display name the create dialog accepts for a worktree. */
export const WORKBENCH_WORKTREE_NAME_MAX_CHARS = 60;

/** How often the daemon recomputes and broadcasts every worktree's git status. */
export const WORKBENCH_WORKTREE_STATUS_INTERVAL_MS = 5_000;

/** The branch prefix every workbench worktree's branch carries. */
export const WORKBENCH_BRANCH_PREFIX = "workbench/";

/** The username git is handed beside an installation token. */
export const WORKBENCH_GIT_CREDENTIAL_USERNAME = "x-access-token";

// Git resolves an unqualified helper name to `git-credential-<name>` on PATH,
// which is how the candidate's git reaches the daemon without holding a token.
/** The credential helper name written into the sandbox's global git config. */
export const WORKBENCH_GIT_CREDENTIAL_HELPER_NAME = "workbench";

/** Where the template leaves the `reference-transaction` hook for the daemon to install. */
export const WORKBENCH_GIT_HOOK_TEMPLATE_PATH =
  "/home/user/.workbench/reference-transaction";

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

// Exhaustive on purpose: a new kind cannot compile until someone decides which
// edges may post it, and server kinds are never accepted from any edge. The
// agent kinds accept the harness source too, since an own-harness assessment
// reports the same lifecycle without a sandbox daemon; the human-behavior kinds
// accept it as well, since the editor extension is the harness's presence source.
/** The edges each session event kind may arrive through. */
export const SESSION_EVENT_SOURCES_BY_KIND: Record<
  AssessmentSessionEventKind,
  readonly SessionEventSource[]
> = {
  [AssessmentSessionEventKind.SandboxCreated]: [SessionEventSource.Server],
  [AssessmentSessionEventKind.SandboxResumed]: [SessionEventSource.Server],
  [AssessmentSessionEventKind.SandboxPaused]: [SessionEventSource.Server],
  [AssessmentSessionEventKind.SandboxTerminated]: [SessionEventSource.Server],
  [AssessmentSessionEventKind.SandboxBooted]: [SessionEventSource.Daemon],
  [AssessmentSessionEventKind.TerminalCommandExecuted]: [
    SessionEventSource.Daemon,
    SessionEventSource.Harness,
  ],
  [AssessmentSessionEventKind.BranchPushed]: [SessionEventSource.Daemon],
  [AssessmentSessionEventKind.AgentCredentialConnected]: [
    SessionEventSource.Daemon,
  ],
  [AssessmentSessionEventKind.AgentSessionStarted]: [
    SessionEventSource.Daemon,
    SessionEventSource.Harness,
  ],
  [AssessmentSessionEventKind.AgentSessionClosed]: [
    SessionEventSource.Daemon,
    SessionEventSource.Harness,
  ],
  [AssessmentSessionEventKind.PromptSubmitted]: [
    SessionEventSource.Daemon,
    SessionEventSource.Harness,
  ],
  [AssessmentSessionEventKind.AgentTurnCompleted]: [
    SessionEventSource.Daemon,
    SessionEventSource.Harness,
  ],
  [AssessmentSessionEventKind.AgentTurnInterrupted]: [
    SessionEventSource.Daemon,
    SessionEventSource.Harness,
  ],
  [AssessmentSessionEventKind.AgentTurnFailed]: [
    SessionEventSource.Daemon,
    SessionEventSource.Harness,
  ],
  [AssessmentSessionEventKind.AgentToolUsed]: [
    SessionEventSource.Daemon,
    SessionEventSource.Harness,
  ],
  [AssessmentSessionEventKind.WorktreeCreated]: [SessionEventSource.Daemon],
  [AssessmentSessionEventKind.WorktreeDeleted]: [SessionEventSource.Daemon],
  [AssessmentSessionEventKind.FileSaved]: [
    SessionEventSource.Daemon,
    SessionEventSource.Harness,
  ],
  [AssessmentSessionEventKind.PreviewPortOpened]: [SessionEventSource.Daemon],
  [AssessmentSessionEventKind.PreviewPortClosed]: [SessionEventSource.Daemon],
  [AssessmentSessionEventKind.ContextCompacted]: [SessionEventSource.Harness],
  [AssessmentSessionEventKind.AgentCommandExpanded]: [SessionEventSource.Harness],
  [AssessmentSessionEventKind.AgentPermissionRequested]: [SessionEventSource.Harness],
  [AssessmentSessionEventKind.AgentPermissionDenied]: [SessionEventSource.Harness],
  [AssessmentSessionEventKind.AgentToolBatchCompleted]: [SessionEventSource.Harness],
  [AssessmentSessionEventKind.AgentNotification]: [SessionEventSource.Harness],
  [AssessmentSessionEventKind.AgentInstructionsLoaded]: [SessionEventSource.Harness],
  [AssessmentSessionEventKind.AgentConfigChanged]: [SessionEventSource.Harness],
  [AssessmentSessionEventKind.AgentModelSwitched]: [SessionEventSource.Harness],
  [AssessmentSessionEventKind.AgentCwdChanged]: [SessionEventSource.Harness],
  [AssessmentSessionEventKind.AgentTaskCreated]: [SessionEventSource.Harness],
  [AssessmentSessionEventKind.AgentTaskCompleted]: [SessionEventSource.Harness],
  [AssessmentSessionEventKind.WorkbenchOpened]: [SessionEventSource.Browser],
  [AssessmentSessionEventKind.WorkbenchHeartbeat]: [
    SessionEventSource.Browser,
    SessionEventSource.Harness,
  ],
  [AssessmentSessionEventKind.VisibilityChanged]: [SessionEventSource.Browser],
  [AssessmentSessionEventKind.IdleStarted]: [
    SessionEventSource.Browser,
    SessionEventSource.Harness,
  ],
  [AssessmentSessionEventKind.IdleEnded]: [
    SessionEventSource.Browser,
    SessionEventSource.Harness,
  ],
  [AssessmentSessionEventKind.PanelToggled]: [SessionEventSource.Browser],
  [AssessmentSessionEventKind.TerminalToggled]: [SessionEventSource.Browser],
  [AssessmentSessionEventKind.TabSwitched]: [SessionEventSource.Browser],
  [AssessmentSessionEventKind.WorktreeSwitched]: [SessionEventSource.Browser],
  [AssessmentSessionEventKind.FileOpened]: [SessionEventSource.Browser],
  [AssessmentSessionEventKind.DiffPanelDwell]: [
    SessionEventSource.Browser,
    SessionEventSource.Harness,
  ],
  [AssessmentSessionEventKind.DiffFileViewed]: [
    SessionEventSource.Browser,
    SessionEventSource.Harness,
  ],
  [AssessmentSessionEventKind.PreviewOpened]: [SessionEventSource.Browser],
};

/** The longest duration any session event payload may report. */
export const WORKBENCH_TELEMETRY_MAX_DURATION_MS = 24 * 60 * 60 * 1000;

/** The longest worktree-relative path a session event may carry. */
export const WORKBENCH_FILE_PATH_MAX_CHARS = 1_024;

/** The longest command line a terminal event keeps; emitters truncate to it. */
export const WORKBENCH_TERMINAL_COMMAND_MAX_CHARS = 2_000;

/** The longest prompt text an event keeps; emitters truncate to it. */
export const WORKBENCH_PROMPT_TEXT_MAX_CHARS = 32_000;

/** The most commit SHAs one `branch_pushed` event lists, newest first. */
export const WORKBENCH_BRANCH_PUSH_MAX_SHAS = 250;

/** Matches one full lowercase git object id. */
export const GIT_SHA_PATTERN = /^[0-9a-f]{40}$/;

/** The ref namespace a successful push moves in the sandbox's clone. */
export const WORKBENCH_REMOTE_BRANCH_REF_PREFIX = "refs/remotes/origin/";

// Sized above the prompt-text cap so the one legitimately large payload fits
// with its counts beside it.
/** The largest serialized payload the ingest service stores. */
export const WORKBENCH_TELEMETRY_MAX_PAYLOAD_CHARS = 40_000;

/** The most events one telemetry batch may carry. */
export const WORKBENCH_TELEMETRY_MAX_BATCH_EVENTS = 200;

// Covers the pagehide beacon as the candidate leaves and the daemon's last
// flush before terminate, without letting a stale tab write for days.
/** How long after an assessment closes its telemetry is still accepted. */
export const WORKBENCH_TELEMETRY_LATE_GRACE_MS = 15 * 60 * 1000;

// Below this the offset is indistinguishable from network latency.
/** The smallest emitter clock skew the ingest service corrects for. */
export const WORKBENCH_TELEMETRY_SKEW_CORRECTION_MIN_MS = 2_000;

/** The largest browser telemetry request body accepted. */
export const WORKBENCH_TELEMETRY_MAX_BODY_BYTES = 256 * 1024;

/** Browser telemetry requests allowed per candidate per window. */
export const WORKBENCH_TELEMETRY_RATE_LIMIT = 120;

/** The browser telemetry rate-limit window, in seconds. */
export const WORKBENCH_TELEMETRY_RATE_LIMIT_WINDOW_SECONDS = 60;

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

/** How often the browser re-checks whether the idle threshold has passed. */
export const WORKBENCH_IDLE_CHECK_INTERVAL_MS = 5_000;

/** How many session events one page of the business event log shows. */
export const WORKBENCH_SESSION_EVENT_PAGE_SIZE = 100;

/** The longest base64 command the shell hook may hand the daemon. */
export const WORKBENCH_IPC_COMMAND_BASE64_MAX_CHARS = 1_048_576;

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

// Not a worktree id: the setup-token PTY is one command, not a shell, so it
// rides its own reserved terminal channel that the shell path never claims.
/** The terminal channelId the `claude setup-token` PTY streams on. */
export const WORKBENCH_SETUP_TOKEN_CHANNEL_ID = "claude-setup-token";

// Captures the OAuth token `claude setup-token` prints so the reader can hold it
// for escrow; redaction of the stream still runs through WORKBENCH_SECRET_PATTERNS.
/** The shape of the Claude Code OAuth token in the setup-token output. */
export const WORKBENCH_AGENT_OAUTH_TOKEN_PATTERN = /sk-ant-oat[\w-]+/;

/** Bounds the escrowed agent token: long enough to hold one, short enough to reject junk. */
export const WORKBENCH_AGENT_TOKEN_MIN_CHARS = 20;
export const WORKBENCH_AGENT_TOKEN_MAX_CHARS = 500;

// Sandbox-wide, not per session: three concurrent Claude Code processes is what
// 02's template sizes memory for; a fourth prompt queues rather than rejects.
/** The most agent turns that may run at once across a sandbox. */
export const WORKBENCH_MAX_RUNNING_TURNS = 3;

/** The most tool-output characters a transcript row keeps; the daemon truncates to it. */
export const WORKBENCH_TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS = 16_000;

/** How many transcript rows one page loads, newest first. */
export const WORKBENCH_TRANSCRIPT_PAGE_SIZE = 100;

/** How long a session sits without a turn before the daemon disposes its handle. */
export const WORKBENCH_AGENT_IDLE_DISPOSE_MS = 5 * 60 * 1000;

/** How long the daemon waits for an interrupt to land before synthesizing the result. */
export const WORKBENCH_AGENT_INTERRUPT_TIMEOUT_MS = 15_000;

// A disposed handle closes its prompt stream so the process can flush its session
// file for the next resume, then aborts; this bounds that graceful shutdown.
/** How long the daemon lets a disposed agent process exit before it aborts it. */
export const WORKBENCH_AGENT_DISPOSE_GRACE_MS = 2_000;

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

/** How stale uncommitted work must be before the header quietly warns about it. */
export const WORKBENCH_UNCOMMITTED_WARN_MS = 10 * 60 * 1000;

// A backstop for E2B's own timeout pausing a sandbox without the cron: the daemon
// pushes existing commits after this much quiet, idempotent with the cron's push.
/** How long the daemon stays idle before it proactively pushes committed work. */
export const WORKBENCH_DAEMON_IDLE_PUSH_MS = 3 * 60 * 1000;

// The cron pauses anyway on timeout: the commits survive E2B's snapshot and push
// on resume, so a slow daemon never blocks the pause it was asked to prepare for.
/** How long the pause cron waits on the daemon's prepare-pause before pausing regardless. */
export const WORKBENCH_PREPARE_PAUSE_TIMEOUT_MS = 10_000;

/** The daemon HTTP route the pause cron posts to before it pauses a sandbox. */
export const WORKBENCH_PREPARE_PAUSE_PATH = "/prepare-pause";

// The daemon ignores the token's user for prepare-pause; only the sandbox and
// assessment are checked, so a server-initiated pause names itself the actor.
/** The actor a server-minted, user-less workbench token is attributed to. */
export const WORKBENCH_SYSTEM_ACTOR_ID = "system";

/** The shortest dwell segment worth reporting; below it the candidate only glanced. */
export const WORKBENCH_DWELL_MIN_SEGMENT_MS = 1_000;

/** How often the dwell machine re-checks an open segment so a long read still reports. */
export const WORKBENCH_DWELL_TICK_INTERVAL_MS = 5_000;

// Long enough that a working candidate's bursts collapse to one recompute, short
// enough that a paused recruiter view is never more than a minute stale.
/** How long the rollup waits for a candidate's telemetry to settle before recomputing. */
export const WORKBENCH_METRICS_ROLLUP_DEBOUNCE = "60s";

// A busy agent sends a telemetry batch every minute, so each one restarts the
// debounce and, uncapped, the rollup never runs until the candidate stops working.
/** The longest the rollup debounce can be extended before it recomputes anyway. */
export const WORKBENCH_METRICS_ROLLUP_MAX_WAIT = "3m";

/** Retries for the metrics rollup function. */
export const WORKBENCH_METRICS_ROLLUP_RETRIES = 3;

// A heartbeat lands every WORKBENCH_HEARTBEAT_INTERVAL_MS; a gap past this many
// milliseconds means the tab was hidden or gone, so the span in between is not
// active time and is capped rather than summed.
/** The largest gap between heartbeats still counted as continuous active time. */
export const WORKBENCH_ACTIVE_HEARTBEAT_GAP_MS = 30_000;

/** The shortest post-turn diff dwell that counts as actually reviewing the change. */
export const WORKBENCH_REVIEW_MIN_DWELL_MS = 3_000;

// Two, globally: the default route is the Gemini free tier, whose per-minute
// request ceiling is the real constraint, not our own throughput.
/** How many assessments may be scoring prompts at once; sessions within one run in turn. */
export const WORKBENCH_PROMPT_SCORE_CONCURRENCY = 2;

/** Retries per session-scoring step; a 429 rides these with backoff. */
export const WORKBENCH_PROMPT_SCORE_RETRIES = 2;

/** The most characters of one session's rendered transcript the judge is sent. */
export const WORKBENCH_PROMPT_SCORE_TRANSCRIPT_MAX_CHARS = 200_000;

/** The most characters of one prompt shown to the judge; a pasted wall is cut head and tail. */
export const WORKBENCH_PROMPT_SCORE_PROMPT_MAX_CHARS = 4_000;

// Tried in order until the render fits the transcript budget; the last tier
// drops everything but the prompts, which are what is being scored.
/** Per-entry caps on assistant text, largest first; zero keeps prompts only. */
export const WORKBENCH_PROMPT_SCORE_ASSISTANT_CHAR_TIERS = [
  2_000, 400, 0,
] as const;

/** The most characters of a judge's rationale that are kept. */
export const WORKBENCH_PROMPT_SCORE_RATIONALE_MAX_CHARS = 600;

/** The lowest score on every prompt-quality dimension. */
export const WORKBENCH_PROMPT_SCORE_MIN = 1;

/** The highest score on every prompt-quality dimension. */
export const WORKBENCH_PROMPT_SCORE_MAX = 5;

/** The id prefix of each prompt row in the prompt timeline, followed by its session event id. */
export const WORKBENCH_PROMPT_ANCHOR_PREFIX = "prompt-";

// A single collapsed transcript or search line stays legible without spending a
// model's window or a sheet's width on one row, so every snippet is clipped to this.
/** The most characters of one collapsed activity snippet. */
export const ACTIVITY_SNIPPET_MAX_CHARS = 240;

// Rendered in rubric order so a reader learns the four questions by repetition.
/** Display copy for each prompt-quality dimension, in the order they are listed. */
export const PROMPT_QUALITY_DIMENSION_LABELS: Record<PromptQualityDimensionKey, string> = {
  specificity: "Specificity",
  context: "Context",
  decomposition: "Decomposition",
  verification: "Verification",
};

// /////////////////////////////////////////////
/* Reasoning graph */
// /////////////////////////////////////////////

/** The scheduler cron: an integer gate this cheap can run every hour. */
export const WORKBENCH_REASONING_SCHEDULE_CRON = "0 * * * *";

/** New counted commits since the last snapshot before an assessment is enqueued. */
export const WORKBENCH_REASONING_MIN_NEW_COMMITS = 3;

/** How many assessments may snapshot reasoning at once. */
export const WORKBENCH_REASONING_CONCURRENCY = 2;

/** Retries per snapshot run. */
export const WORKBENCH_REASONING_RETRIES = 2;

/** Retries for the scheduler pass; the next hourly run is its real retry. */
export const WORKBENCH_REASONING_SCHEDULE_RETRIES = 1;

/** A `pending` row older than this is orphaned, and blocks nothing younger. */
export const WORKBENCH_REASONING_PENDING_STALE_MS = 60 * 60 * 1000;

/** An idle gap at or above this is kept as one line; shorter idles vanish. */
export const WORKBENCH_REASONING_GAP_MIN_MS = 10 * 60 * 1000;

/** The most characters one chunk of compacted activity may reach before it splits. */
export const WORKBENCH_REASONING_CHUNK_MAX_CHARS = 48_000;

/** The most characters of the prior node index sent to the judge. */
export const WORKBENCH_REASONING_PRIOR_INDEX_MAX_CHARS = 12_000;

/** The most characters of the rewritten narrative that are stored. */
export const WORKBENCH_REASONING_NARRATIVE_MAX_CHARS = 6_000;

/** The most characters of the run's brief prose sent to the judge. */
export const WORKBENCH_REASONING_BRIEF_MAX_CHARS = 8_000;

/** The most characters of one prompt echoed into the slice. */
export const WORKBENCH_REASONING_PROMPT_MAX_CHARS = 2_000;

/** The most characters of one assistant message echoed into the slice. */
export const WORKBENCH_REASONING_ASSISTANT_MAX_CHARS = 600;

/** The most characters of one prompt a full-detail slice echoes. */
export const WORKBENCH_REASONING_FULL_PROMPT_MAX_CHARS = 8_000;

/** The most characters of one assistant message a full-detail slice echoes. */
export const WORKBENCH_REASONING_FULL_ASSISTANT_MAX_CHARS = 4_000;

/** The most characters of a tool's input (a command, a pattern) a full-detail slice echoes. */
export const WORKBENCH_REASONING_FULL_TOOL_INPUT_MAX_CHARS = 400;

// Head and tail are both kept: a test run's verdict and a stack trace's cause
// sit at opposite ends of the output.
/** The most characters of a failed or shell tool's output a full-detail slice echoes. */
export const WORKBENCH_REASONING_FULL_TOOL_OUTPUT_MAX_CHARS = 600;

/** The most nodes one cumulative graph may hold before new ones are refused. */
export const WORKBENCH_REASONING_MAX_NODES = 150;

/** The most new nodes one chunk's judge pass may add. */
export const WORKBENCH_REASONING_MAX_NEW_NODES_PER_CHUNK = 12;

/** The most chunks one run processes; the rest carry over to the next run. */
export const WORKBENCH_REASONING_MAX_CHUNKS_PER_RUN = 6;

/** The most open threads one graph carries forward. */
export const WORKBENCH_REASONING_MAX_OPEN_THREADS = 8;

/** Judge attempts per chunk when too many citations fail verification. */
export const WORKBENCH_REASONING_VERIFY_ATTEMPTS = 2;

/** The dropped-node ratio above which a chunk's judge pass is retried once. */
export const WORKBENCH_REASONING_MAX_DROPPED_NODE_RATIO = 0.5;

/** Bumped when the system rubric changes, so caching and mixing stay legible. */
export const WORKBENCH_REASONING_PROMPT_VERSION = 1;

/** The per-call timeout for the reasoning judge. */
export const WORKBENCH_REASONING_TIMEOUT_MS = 120_000;

// Pivot is drawn as the work it turned into, with a marker on top, so it
// never reads as a phase of its own.
/** The coarse phase each reasoning step kind is drawn as on the approach strip. */
export const REASONING_STEP_FAMILY_BY_KIND: Record<ReasoningStepKind, ReasoningStepFamily> = {
  [ReasoningStepKind.Explore]: ReasoningStepFamily.Understand,
  [ReasoningStepKind.Plan]: ReasoningStepFamily.Understand,
  [ReasoningStepKind.Decide]: ReasoningStepFamily.Understand,
  [ReasoningStepKind.Implement]: ReasoningStepFamily.Build,
  [ReasoningStepKind.Refactor]: ReasoningStepFamily.Build,
  [ReasoningStepKind.Ship]: ReasoningStepFamily.Build,
  [ReasoningStepKind.Pivot]: ReasoningStepFamily.Build,
  [ReasoningStepKind.Verify]: ReasoningStepFamily.Check,
  [ReasoningStepKind.Debug]: ReasoningStepFamily.Check,
  [ReasoningStepKind.Stall]: ReasoningStepFamily.Stalled,
};

/** Display copy for each reasoning step family. */
export const REASONING_STEP_FAMILY_LABELS: Record<ReasoningStepFamily, string> = {
  [ReasoningStepFamily.Understand]: "Understand",
  [ReasoningStepFamily.Build]: "Build",
  [ReasoningStepFamily.Check]: "Check",
  [ReasoningStepFamily.Stalled]: "Stalled",
};

// An ordinal step of the chart ramp, validated light and dark; stalled time is
// neutral gray so it never reads as a phase of work.
/** The fill each reasoning step family is drawn in. */
export const REASONING_STEP_FAMILY_FILLS: Record<ReasoningStepFamily, string> = {
  [ReasoningStepFamily.Understand]: "bg-chart-2",
  [ReasoningStepFamily.Build]: "bg-chart-3",
  [ReasoningStepFamily.Check]: "bg-chart-4",
  [ReasoningStepFamily.Stalled]: "bg-muted-foreground/40",
};

/** Display copy for each reasoning step kind, as the approach step list names it. */
export const REASONING_STEP_KIND_LABELS: Record<ReasoningStepKind, string> = {
  [ReasoningStepKind.Explore]: "Explore",
  [ReasoningStepKind.Plan]: "Plan",
  [ReasoningStepKind.Decide]: "Decide",
  [ReasoningStepKind.Implement]: "Implement",
  [ReasoningStepKind.Verify]: "Verify",
  [ReasoningStepKind.Debug]: "Debug",
  [ReasoningStepKind.Pivot]: "Pivot",
  [ReasoningStepKind.Refactor]: "Refactor",
  [ReasoningStepKind.Ship]: "Ship",
  [ReasoningStepKind.Stall]: "Stall",
};

/** How each non-`next` reasoning edge reads, as a connector from its source step. */
export const REASONING_EDGE_KIND_LABELS: Record<ReasoningEdgeKind, string> = {
  [ReasoningEdgeKind.Next]: "then",
  [ReasoningEdgeKind.Branch]: "branched to",
  [ReasoningEdgeKind.Pivot]: "pivoted to",
  [ReasoningEdgeKind.ReturnsTo]: "returned to",
  [ReasoningEdgeKind.Verifies]: "verified",
  [ReasoningEdgeKind.Fixes]: "fixed",
  [ReasoningEdgeKind.Revises]: "revised",
};

/** Display copy for each working habit. */
export const WORKING_HABIT_LABELS: Record<WorkingHabitKind, string> = {
  [WorkingHabitKind.Steering]: "Steering",
  [WorkingHabitKind.Checking]: "Checking",
  [WorkingHabitKind.HandsOn]: "Hands-on",
  [WorkingHabitKind.Delegating]: "Delegating",
};

/** What each working habit measures, for the info tooltip on its card. */
export const WORKING_HABIT_DESCRIPTIONS: Record<WorkingHabitKind, string> = {
  [WorkingHabitKind.Steering]: "How they directed the agent: how often they prompted, planned first, or stopped it mid-turn.",
  [WorkingHabitKind.Checking]: "How they verified the agent's work: reading its diffs and running commands themselves.",
  [WorkingHabitKind.HandsOn]: "The changes they made themselves rather than through the agent.",
  [WorkingHabitKind.Delegating]: "How much work they handed to the agent, and how often a turn failed.",
};
