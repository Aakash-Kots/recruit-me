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
