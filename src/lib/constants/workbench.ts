import { WorkbenchSandboxStatus } from "@/lib/enums/workbench";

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
