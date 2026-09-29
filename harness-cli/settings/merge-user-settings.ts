import { copyFile, stat } from "node:fs/promises";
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

type UserSettings = Readonly<Record<string, unknown>>;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Null for a file that is not a JSON object: comments, trailing commas or a
// half-edited file are the candidate's to fix, never ours to rewrite.
function parseSettings(text: string): UserSettings | null {
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as UserSettings)
      : null;
  } catch {
    return null;
  }
}

function readCleanupPeriod(settings: UserSettings): number | null {
  const value = settings.cleanupPeriodDays;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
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

  const backupFile =
    text === null
      ? null
      : `${settingsFile}.kismet-backup-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  const mode = text === null ? undefined : (await stat(settingsFile)).mode & 0o777;
  if (backupFile !== null) await copyFile(settingsFile, backupFile);
  await writeFileAtomic({
    path: settingsFile,
    contents: `${JSON.stringify({ ...settings, cleanupPeriodDays }, null, 2)}\n`,
    mode,
  });
  return { outcome: SettingsMergeOutcome.Written, previousCleanupPeriodDays, backupFile };
}

/** The retention Claude Code's user settings set, or null when unset or unreadable. */
export async function readUserCleanupPeriodDays(settingsFile: string): Promise<number | null> {
  const text = await readTextFile(settingsFile);
  const settings = text === null ? null : parseSettings(text);
  return settings === null ? null : readCleanupPeriod(settings);
}
