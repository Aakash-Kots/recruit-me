import { homedir } from "node:os";
import { join } from "node:path";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The on-disk locations one connected assessment reads and writes. */
export type AssessmentPaths = {
  /** Token and origin, written at connect with owner-only permissions. */
  connectionFile: string;
  /** Per-session ordinal counter, turn count, and prompt timing. */
  sessionsFile: string;
  /** Append-only JSONL of mapped events and transcript rows awaiting a flush. */
  spoolFile: string;
  /** Advisory lock serializing concurrent hook processes for this assessment. */
  lockFile: string;
  /** Last flush time, last server status, and any drop reason, for `status`. */
  statusFile: string;
  /** The directory holding this assessment's state files. */
  stateDir: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const APP_DIR = "recruit-me";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// XDG with the documented fallbacks, so config and durable state land where a
// candidate's tools expect them on Linux and stay under the home dir elsewhere.
function configHome(): string {
  return process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config");
}

function stateHome(): string {
  return process.env.XDG_STATE_HOME ?? join(homedir(), ".local", "state");
}

// /////////////////////////////////////////////
/* Paths */
// /////////////////////////////////////////////

/** Resolve every on-disk path one assessment's connection and spool use. */
export function assessmentPaths(assessmentId: string): AssessmentPaths {
  const stateDir = join(stateHome(), APP_DIR, assessmentId);
  return {
    connectionFile: join(configHome(), APP_DIR, `${assessmentId}.json`),
    sessionsFile: join(stateDir, "sessions.json"),
    spoolFile: join(stateDir, "spool.jsonl"),
    lockFile: join(stateDir, "spool.lock"),
    statusFile: join(stateDir, "status.json"),
    stateDir,
  };
}
