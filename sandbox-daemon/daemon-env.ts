// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** Everything the web app injects into the daemon process at sandbox create. */
export type DaemonEnv = {
  assessmentId: string;
  sandboxId: string;
  /** Bearer for the Hono daemon API; its sha256 is the stored token hash. */
  daemonToken: string;
  /** The per-sandbox derived secret access tokens are verified against. */
  accessSecret: string;
  port: number;
  apiBaseUrl: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function readRequired(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === "") {
    throw new Error(`${name} is not set; the daemon cannot start.`);
  }

  return value;
}

// Read once at start rather than at each use, so a sandbox that was started
// without its secrets dies immediately instead of at the first clone.
/** The injected environment, or a thrown error naming the variable that is missing. */
export function readDaemonEnv(): DaemonEnv {
  return {
    assessmentId: readRequired("WORKBENCH_ASSESSMENT_ID"),
    sandboxId: readRequired("WORKBENCH_SANDBOX_ID"),
    daemonToken: readRequired("WORKBENCH_DAEMON_TOKEN"),
    accessSecret: readRequired("WORKBENCH_ACCESS_SECRET"),
    port: Number(readRequired("WORKBENCH_DAEMON_PORT")),
    apiBaseUrl: readRequired("WORKBENCH_API_PUBLIC_URL").replace(/\/+$/, ""),
  };
}
