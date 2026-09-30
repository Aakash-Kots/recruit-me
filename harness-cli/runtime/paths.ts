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

/** The on-disk locations the agentic profile's device connection reads and writes. */
export type ProfilePaths = {
  /** Device token, device id and origin, written at connect with owner-only permissions. */
  configFile: string;
  /** The directory holding every profile state file below. */
  stateDir: string;
  /** Transcript file path to the source offset the server acknowledged. */
  offsetsFile: string;
  /** Project key to its local capture status and whether its backlog has caught up. */
  projectsFile: string;
  /** What `profile connect` changed in the Claude Code user settings. */
  settingsChangesFile: string;
  /** Last upload, last server status, revoked flag and last error, for `profile status`. */
  statusFile: string;
  /** Advisory lock serializing offset updates across concurrent syncs and hooks. */
  lockFile: string;
};

/** Where Claude Code keeps a user's transcripts and settings on this machine. */
export type ClaudeUserPaths = {
  /** One directory per launch directory, each holding session transcripts. */
  projectsDir: string;
  /** The user-level settings file `profile connect` merges into. */
  settingsFile: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const APP_DIR = "kismet";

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

/** Resolve every on-disk path the agentic profile's device connection uses. */
export function profilePaths(): ProfilePaths {
  const stateDir = join(stateHome(), APP_DIR, "profile");
  return {
    configFile: join(configHome(), APP_DIR, "profile.json"),
    stateDir,
    offsetsFile: join(stateDir, "offsets.json"),
    projectsFile: join(stateDir, "projects.json"),
    settingsChangesFile: join(stateDir, "settings-changes.json"),
    statusFile: join(stateDir, "status.json"),
    lockFile: join(stateDir, "lock"),
  };
}

// Claude Code moves its whole config directory, transcripts included, when
// `CLAUDE_CONFIG_DIR` is set.
/** Resolve Claude Code's transcript directory and user settings file. */
export function claudeUserPaths(): ClaudeUserPaths {
  const configDir = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
  return {
    projectsDir: join(configDir, "projects"),
    settingsFile: join(configDir, "settings.json"),
  };
}

// Windows is out of scope for v1, so it has no managed-settings path here.
/** Claude Code's machine-wide managed settings file, or null on a platform v1 does not cover. */
export function claudeManagedSettingsFile(): string | null {
  switch (process.platform) {
    case "darwin":
      return "/Library/Application Support/ClaudeCode/managed-settings.json";
    case "linux":
      return "/etc/claude-code/managed-settings.json";
    default:
      return null;
  }
}
