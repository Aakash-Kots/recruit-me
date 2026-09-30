import { rm } from "node:fs/promises";
import { AgenticCaptureProjectStatus } from "@/lib/enums/agentic-profile";
import { withFileLock } from "../runtime/file-lock.ts";
import { profilePaths } from "../runtime/paths.ts";
import { readTextFile } from "../runtime/read-text-file.ts";
import { writeFileAtomic } from "../runtime/write-file-atomic.ts";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// The server's three statuses plus `declined`, which never leaves the machine:
// a repository left unticked is never announced, so not even its name is sent.
/** A project's capture status as this machine last learned it. */
export enum LocalProjectStatus {
  Included = "included",
  Pending = "pending",
  Excluded = "excluded",
  Declined = "declined",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The device connection `profile connect` stores, mode 0600. */
export type ProfileConnection = {
  deviceToken: string;
  deviceId: string;
  apiOrigin: string;
  candidateEmail: string;
  /** ISO time the device was connected. */
  connectedAt: string;
};

/** One project's local status, keyed by project key in `projects.json`. */
export type LocalProject = {
  status: LocalProjectStatus;
  /** False until every on-disk session of an included project has caught up. */
  backlogComplete: boolean;
};

/** Every project this machine has decided on or heard about, by project key. */
export type LocalProjects = Readonly<Record<string, LocalProject>>;

/** Transcript file path to the source offset the server acknowledged. */
export type TranscriptOffsets = Readonly<Record<string, number>>;

/** What the last upload did, for `profile status`. */
export type ProfileStatusRecord = {
  /** ISO time of the last acknowledged range. */
  lastUploadAt: string | null;
  lastServerStatus: number | null;
  /** Set by a 401; stops every later upload until the machine reconnects. */
  revoked: boolean;
  lastError: string | null;
};

/** What `profile connect` changed in the Claude Code user settings, so it can be reported and reverted. */
export type ProfileSettingsChanges = {
  settingsFile: string;
  /** Whether connect raised `cleanupPeriodDays`; the two fields after it mean nothing otherwise. */
  raisedCleanupPeriod: boolean;
  /** The value before connect raised it; null when it was unset. */
  previousCleanupPeriodDays: number | null;
  /** The backup written before the first change, when the file existed. */
  backupFile: string | null;
  /** The profile hook command connect added; null when live capture was never installed. */
  hookCommand: string | null;
  /** Hook events whose arrays connect created, so disconnect removes them only if left empty. */
  createdHookEvents: readonly string[];
  /** Whether connect created the `hooks` key itself. */
  createdHooksKey: boolean;
};

/** How long a caller will wait for the profile lock. */
export type ProfileLockOptions = {
  /** Defaults to five minutes; a hook waits far less and defers instead. */
  acquireTimeoutMs?: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A holder does one range: a read, a condense and one request with its retries,
// all well inside this. A stolen lock only costs a redundant upload, since the
// server's offset is the authority.
const PROFILE_LOCK_STALE_MS = 5 * 60 * 1000;
const PROFILE_LOCK_ACQUIRE_TIMEOUT_MS = 5 * 60 * 1000;

const EMPTY_STATUS: ProfileStatusRecord = {
  lastUploadAt: null,
  lastServerStatus: null,
  revoked: false,
  lastError: null,
};

const LOCAL_PROJECT_STATUSES: ReadonlySet<string> = new Set(
  Object.values(LocalProjectStatus),
);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isProfileConnection(value: unknown): value is ProfileConnection {
  return (
    isObject(value) &&
    typeof value.deviceToken === "string" &&
    typeof value.deviceId === "string" &&
    typeof value.apiOrigin === "string" &&
    typeof value.candidateEmail === "string" &&
    typeof value.connectedAt === "string"
  );
}

function isLocalProject(value: unknown): value is LocalProject {
  return (
    isObject(value) &&
    typeof value.status === "string" &&
    LOCAL_PROJECT_STATUSES.has(value.status) &&
    typeof value.backlogComplete === "boolean"
  );
}

function isLocalProjects(value: unknown): value is LocalProjects {
  return isObject(value) && Object.values(value).every(isLocalProject);
}

function isTranscriptOffsets(value: unknown): value is TranscriptOffsets {
  return (
    isObject(value) &&
    Object.values(value).every(
      (offset) => Number.isSafeInteger(offset) && (offset as number) >= 0,
    )
  );
}

function isProfileStatus(value: unknown): value is ProfileStatusRecord {
  return (
    isObject(value) &&
    (value.lastUploadAt === null || typeof value.lastUploadAt === "string") &&
    (value.lastServerStatus === null || typeof value.lastServerStatus === "number") &&
    typeof value.revoked === "boolean" &&
    (value.lastError === null || typeof value.lastError === "string")
  );
}

// A file written before live capture existed only ever recorded a raise and has
// no hook fields; it reads as "raised, no hooks added" so nothing is lost.
function toSettingsChanges(value: unknown): ProfileSettingsChanges | null {
  if (
    !isObject(value) ||
    typeof value.settingsFile !== "string" ||
    (value.previousCleanupPeriodDays !== null &&
      typeof value.previousCleanupPeriodDays !== "number") ||
    (value.backupFile !== null && typeof value.backupFile !== "string")
  ) {
    return null;
  }
  const createdHookEvents = Array.isArray(value.createdHookEvents)
    ? value.createdHookEvents.filter((event): event is string => typeof event === "string")
    : [];
  return {
    settingsFile: value.settingsFile,
    raisedCleanupPeriod: value.raisedCleanupPeriod !== false,
    previousCleanupPeriodDays: value.previousCleanupPeriodDays,
    backupFile: value.backupFile,
    hookCommand: typeof value.hookCommand === "string" ? value.hookCommand : null,
    createdHookEvents,
    createdHooksKey: value.createdHooksKey === true,
  };
}

// A corrupt state file reads as absent: offsets fall back to 0 and the server
// answers with the offset it holds, so nothing is lost or sent twice.
async function readJsonFile<T>(
  path: string,
  isValid: (value: unknown) => value is T,
): Promise<T | null> {
  const text = await readTextFile(path);
  if (text === null) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    return isValid(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function writeJsonFile(path: string, value: unknown, mode?: number): Promise<void> {
  await writeFileAtomic({ path, contents: `${JSON.stringify(value, null, 2)}\n`, mode });
}

// /////////////////////////////////////////////
/* State */
// /////////////////////////////////////////////

/** Map a status the server answered with to its local mirror. */
export function toLocalProjectStatus(
  status: AgenticCaptureProjectStatus,
): LocalProjectStatus {
  switch (status) {
    case AgenticCaptureProjectStatus.Included:
      return LocalProjectStatus.Included;
    case AgenticCaptureProjectStatus.Pending:
      return LocalProjectStatus.Pending;
    case AgenticCaptureProjectStatus.Excluded:
      return LocalProjectStatus.Excluded;
  }
}

/** Run `body` holding the profile lock, so concurrent syncs and hooks never race the state files. */
export async function withProfileLock<T>(
  body: () => Promise<T>,
  { acquireTimeoutMs = PROFILE_LOCK_ACQUIRE_TIMEOUT_MS }: ProfileLockOptions = {},
): Promise<T> {
  return withFileLock(
    {
      lockFile: profilePaths().lockFile,
      acquireTimeoutMs,
      staleMs: PROFILE_LOCK_STALE_MS,
    },
    body,
  );
}

/** The stored device connection, or null when this machine is not connected. */
export async function readProfileConnection(): Promise<ProfileConnection | null> {
  return readJsonFile(profilePaths().configFile, isProfileConnection);
}

// Owner-only permissions because the file holds the device token.
/** Persist the device connection with 0600 permissions. */
export async function writeProfileConnection(connection: ProfileConnection): Promise<void> {
  await writeJsonFile(profilePaths().configFile, connection, 0o600);
}

/** Every acknowledged transcript offset, empty before the first upload. */
export async function readTranscriptOffsets(): Promise<TranscriptOffsets> {
  return (await readJsonFile(profilePaths().offsetsFile, isTranscriptOffsets)) ?? {};
}

/** Persist every acknowledged transcript offset. */
export async function writeTranscriptOffsets(offsets: TranscriptOffsets): Promise<void> {
  await writeJsonFile(profilePaths().offsetsFile, offsets);
}

/** Every project's local status, empty before the first choice. */
export async function readLocalProjects(): Promise<LocalProjects> {
  return (await readJsonFile(profilePaths().projectsFile, isLocalProjects)) ?? {};
}

/** Persist every project's local status. */
export async function writeLocalProjects(projects: LocalProjects): Promise<void> {
  await writeJsonFile(profilePaths().projectsFile, projects);
}

// Unlocked: callers already hold the profile lock, which is not reentrant.
/** Set one project's local status, keeping its backlog flag. */
export async function setLocalProjectStatus(
  projectKey: string,
  status: LocalProjectStatus,
): Promise<void> {
  const projects = await readLocalProjects();
  await writeLocalProjects({
    ...projects,
    [projectKey]: {
      status,
      backlogComplete: projects[projectKey]?.backlogComplete ?? false,
    },
  });
}

// Unlocked, like `setLocalProjectStatus`; only an included project tracks a backlog.
/** Set whether every on-disk session of an included project has caught up. */
export async function setBacklogComplete(
  projectKey: string,
  backlogComplete: boolean,
): Promise<void> {
  const projects = await readLocalProjects();
  const project = projects[projectKey];
  if (project?.status !== LocalProjectStatus.Included) return;
  await writeLocalProjects({ ...projects, [projectKey]: { ...project, backlogComplete } });
}

/** The last upload outcome, empty before the first upload. */
export async function readProfileStatus(): Promise<ProfileStatusRecord> {
  return (await readJsonFile(profilePaths().statusFile, isProfileStatus)) ?? EMPTY_STATUS;
}

/** Merge fields into the stored upload outcome. */
export async function updateProfileStatus(
  update: Partial<ProfileStatusRecord>,
): Promise<void> {
  const current = await readProfileStatus();
  await writeJsonFile(profilePaths().statusFile, { ...current, ...update });
}

/** What connect changed in the Claude Code settings, or null when it changed nothing. */
export async function readSettingsChanges(): Promise<ProfileSettingsChanges | null> {
  return toSettingsChanges(
    await readJsonFile(profilePaths().settingsChangesFile, isObject),
  );
}

/** Record what connect changed in the Claude Code settings. */
export async function writeSettingsChanges(changes: ProfileSettingsChanges): Promise<void> {
  await writeJsonFile(profilePaths().settingsChangesFile, changes);
}

/** Delete the device connection and every profile state file. */
export async function deleteProfileState(): Promise<void> {
  const { configFile, stateDir } = profilePaths();
  await rm(configFile, { force: true });
  await rm(stateDir, { recursive: true, force: true });
}
