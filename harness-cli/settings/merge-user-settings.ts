import { copyFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  AGENTIC_HOOK_COMMAND,
  AGENTIC_HOOK_EVENTS,
  AGENTIC_HOOK_TIMEOUT_SECONDS,
} from "@/lib/constants/agentic-profile";
import { HarnessHookTransport } from "@/lib/enums/harness";
import { readTextFile } from "../runtime/read-text-file.ts";
import { writeFileAtomic } from "../runtime/write-file-atomic.ts";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** What a merge into the Claude Code user settings did. */
export enum SettingsMergeOutcome {
  Written = "written",
  AlreadySet = "already_set",
  Unparseable = "unparseable",
}

/** What removing the profile hooks from the Claude Code user settings did. */
export enum SettingsRemovalOutcome {
  Removed = "removed",
  NotFound = "not_found",
  Unparseable = "unparseable",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The settings file to merge into and the history retention to raise it to. */
export type MergeUserSettingsInput = {
  settingsFile: string;
  cleanupPeriodDays: number;
};

/** A merge's outcome, with what it replaced or the snippet to add by hand. */
export type SettingsMergeResult =
  | {
      outcome: SettingsMergeOutcome.Written;
      previousCleanupPeriodDays: number | null;
      /** Null when there was no file to back up. */
      backupFile: string | null;
    }
  | { outcome: SettingsMergeOutcome.AlreadySet; cleanupPeriodDays: number }
  | { outcome: SettingsMergeOutcome.Unparseable; snippet: string };

/** The settings file to add the profile hook to, and the command that runs it. */
export type AddUserHooksInput = {
  settingsFile: string;
  /** The exact command string, which is the entry's identity for re-runs and removal. */
  command: string;
};

/** What adding the profile hook did, with what `disconnect` needs to revert exactly that. */
export type AddUserHooksResult =
  | {
      outcome: SettingsMergeOutcome.Written;
      /** Events whose arrays did not exist before, so removal may delete them again. */
      createdHookEvents: string[];
      /** Whether the `hooks` key itself did not exist before. */
      createdHooksKey: boolean;
      /** Null when there was no file to back up. */
      backupFile: string | null;
    }
  | { outcome: SettingsMergeOutcome.AlreadySet }
  | { outcome: SettingsMergeOutcome.Unparseable; snippet: string };

/** The profile hook to remove, and what adding it created. */
export type RemoveUserHooksInput = {
  settingsFile: string;
  command: string;
  createdHookEvents: readonly string[];
  createdHooksKey: boolean;
};

/** What removing the profile hook did. */
export type RemoveUserHooksResult =
  | { outcome: SettingsRemovalOutcome.Removed; backupFile: string | null }
  | { outcome: SettingsRemovalOutcome.NotFound }
  | { outcome: SettingsRemovalOutcome.Unparseable };

type UserSettings = Readonly<Record<string, unknown>>;

type WriteUserSettingsInput = {
  settingsFile: string;
  /** The file's text before this write; null when it did not exist. */
  previousText: string | null;
  settings: UserSettings;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Null for a file that is not a JSON object: comments, trailing commas or a
// half-edited file are the candidate's to fix, never ours to rewrite.
function parseSettings(text: string): UserSettings | null {
  try {
    const parsed: unknown = JSON.parse(text);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function readCleanupPeriod(settings: UserSettings): number | null {
  const value = settings.cleanupPeriodDays;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

// Backed up before every write and replaced atomically, keeping the file's mode.
async function writeUserSettings({
  settingsFile,
  previousText,
  settings,
}: WriteUserSettingsInput): Promise<string | null> {
  const backupFile =
    previousText === null
      ? null
      : `${settingsFile}.kismet-backup-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  const mode = previousText === null ? undefined : (await stat(settingsFile)).mode & 0o777;
  if (backupFile !== null) await copyFile(settingsFile, backupFile);
  await writeFileAtomic({
    path: settingsFile,
    contents: `${JSON.stringify(settings, null, 2)}\n`,
    mode,
  });
  return backupFile;
}

function isProfileHookEntry(entry: unknown, command: string): boolean {
  return isRecord(entry) && entry.command === command;
}

function eventHasCommand(groups: unknown, command: string): boolean {
  return (
    Array.isArray(groups) &&
    groups.some(
      (group) =>
        isRecord(group) &&
        Array.isArray(group.hooks) &&
        group.hooks.some((entry) => isProfileHookEntry(entry, command)),
    )
  );
}

function toHookGroup(command: string): UserSettings {
  return {
    hooks: [
      {
        type: HarnessHookTransport.Command,
        command,
        async: true,
        timeout: AGENTIC_HOOK_TIMEOUT_SECONDS,
      },
    ],
  };
}

function toHooksSnippet(command: string): string {
  const hooks = Object.fromEntries(AGENTIC_HOOK_EVENTS.map((event) => [event, [toHookGroup(command)]]));
  return JSON.stringify({ hooks }, null, 2);
}

// Our entry comes out of every group; a group left empty goes with it, and so
// does an event array only this CLI created.
function withoutProfileHook(
  hooks: Readonly<Record<string, unknown>>,
  { command, createdHookEvents }: RemoveUserHooksInput,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(hooks).flatMap(([event, groups]) => {
      if (!Array.isArray(groups)) return [[event, groups]];
      const kept = groups.flatMap((group: unknown) => {
        if (!isRecord(group) || !Array.isArray(group.hooks)) return [group];
        const remaining = group.hooks.filter((entry) => !isProfileHookEntry(entry, command));
        if (remaining.length === group.hooks.length) return [group];
        return remaining.length === 0 ? [] : [{ ...group, hooks: remaining }];
      });
      return kept.length === 0 && createdHookEvents.includes(event) ? [] : [[event, kept]];
    }),
  );
}

// /////////////////////////////////////////////
/* Merge */
// /////////////////////////////////////////////

// Every other key is kept as parsed; a value already at or above the target is
// left alone, so a candidate who keeps history longer is never lowered.
/** Raise Claude Code's transcript retention in the user settings, backing the file up first. */
export async function mergeUserSettings({
  settingsFile,
  cleanupPeriodDays,
}: MergeUserSettingsInput): Promise<SettingsMergeResult> {
  const text = await readTextFile(settingsFile);
  const settings = text === null ? {} : parseSettings(text);
  if (settings === null) {
    return {
      outcome: SettingsMergeOutcome.Unparseable,
      snippet: `"cleanupPeriodDays": ${cleanupPeriodDays}`,
    };
  }

  const previousCleanupPeriodDays = readCleanupPeriod(settings);
  if (previousCleanupPeriodDays !== null && previousCleanupPeriodDays >= cleanupPeriodDays) {
    return { outcome: SettingsMergeOutcome.AlreadySet, cleanupPeriodDays: previousCleanupPeriodDays };
  }

  const backupFile = await writeUserSettings({
    settingsFile,
    previousText: text,
    settings: { ...settings, cleanupPeriodDays },
  });
  return { outcome: SettingsMergeOutcome.Written, previousCleanupPeriodDays, backupFile };
}

// Appends a group of its own to each event that lacks the command, never editing
// an existing group, so the candidate's own hooks are untouched. A `hooks` value
// of a shape Claude Code would not accept is left for the candidate to fix.
/** Add the profile hook to every live-capture event in the user settings, backing the file up first. */
export async function addUserHooks({
  settingsFile,
  command,
}: AddUserHooksInput): Promise<AddUserHooksResult> {
  const unparseable: AddUserHooksResult = {
    outcome: SettingsMergeOutcome.Unparseable,
    snippet: toHooksSnippet(command),
  };
  const text = await readTextFile(settingsFile);
  const settings = text === null ? {} : parseSettings(text);
  if (settings === null) return unparseable;
  const hooks = settings.hooks ?? {};
  if (!isRecord(hooks)) return unparseable;

  const missing = AGENTIC_HOOK_EVENTS.filter((event) => !eventHasCommand(hooks[event], command));
  if (missing.length === 0) return { outcome: SettingsMergeOutcome.AlreadySet };
  if (missing.some((event) => hooks[event] !== undefined && !Array.isArray(hooks[event]))) {
    return unparseable;
  }

  const added = Object.fromEntries(
    missing.map((event) => {
      const groups = hooks[event];
      return [event, [...(Array.isArray(groups) ? groups : []), toHookGroup(command)]];
    }),
  );
  const backupFile = await writeUserSettings({
    settingsFile,
    previousText: text,
    settings: { ...settings, hooks: { ...hooks, ...added } },
  });
  return {
    outcome: SettingsMergeOutcome.Written,
    createdHookEvents: missing.filter((event) => hooks[event] === undefined),
    createdHooksKey: settings.hooks === undefined,
    backupFile,
  };
}

// The reverse of `addUserHooks`: only entries whose command matches come out,
// and only what adding them created is deleted when left empty.
/** Remove the profile hook from the user settings, backing the file up first. */
export async function removeUserHooks(
  input: RemoveUserHooksInput,
): Promise<RemoveUserHooksResult> {
  const text = await readTextFile(input.settingsFile);
  if (text === null) return { outcome: SettingsRemovalOutcome.NotFound };
  const settings = parseSettings(text);
  if (settings === null) return { outcome: SettingsRemovalOutcome.Unparseable };
  const hooks = settings.hooks;
  if (
    !isRecord(hooks) ||
    !Object.values(hooks).some((groups) => eventHasCommand(groups, input.command))
  ) {
    return { outcome: SettingsRemovalOutcome.NotFound };
  }

  const nextHooks = withoutProfileHook(hooks, input);
  const dropHooksKey = input.createdHooksKey && Object.keys(nextHooks).length === 0;
  const backupFile = await writeUserSettings({
    settingsFile: input.settingsFile,
    previousText: text,
    settings: dropHooksKey
      ? Object.fromEntries(Object.entries(settings).filter(([key]) => key !== "hooks"))
      : { ...settings, hooks: nextHooks },
  });
  return { outcome: SettingsRemovalOutcome.Removed, backupFile };
}

/** The retention Claude Code's user settings set, or null when unset or unreadable. */
export async function readUserCleanupPeriodDays(settingsFile: string): Promise<number | null> {
  const text = await readTextFile(settingsFile);
  const settings = text === null ? null : parseSettings(text);
  return settings === null ? null : readCleanupPeriod(settings);
}

/** Whether the user settings run `command` on any hook event. */
export async function readUserHookInstalled(
  settingsFile: string,
  command: string,
): Promise<boolean> {
  const text = await readTextFile(settingsFile);
  const hooks = text === null ? null : parseSettings(text)?.hooks;
  return isRecord(hooks) && Object.values(hooks).some((groups) => eventHasCommand(groups, command));
}

// An organisation that sets `allowManagedHooksOnly` blocks every user hook, so
// installing ours would silently capture nothing.
/** Whether Claude Code's managed settings block user-level hooks on this machine. */
export async function readManagedHooksOnly(managedSettingsFile: string | null): Promise<boolean> {
  if (managedSettingsFile === null) return false;
  const text = await readTextFile(managedSettingsFile);
  return (text === null ? null : parseSettings(text))?.allowManagedHooksOnly === true;
}

// A published build bakes in its version; running from source has none, so the
// hook runs this checkout's entrypoint and live capture can be tested before a
// publish. Either string is the entry's identity.
/** The command the profile hook entries run on this machine. */
export function profileHookCommand(): string {
  if (process.env.KISMET_CLI_VERSION) return AGENTIC_HOOK_COMMAND;
  const entrypoint = fileURLToPath(new URL("../main.ts", import.meta.url));
  return `${JSON.stringify(process.execPath)} ${JSON.stringify(entrypoint)} profile hook`;
}
