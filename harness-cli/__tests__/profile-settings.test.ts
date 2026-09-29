import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { chmod, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mergeUserSettings, SettingsMergeOutcome } from "../settings/merge-user-settings.ts";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("mergeUserSettings", () => {
  let tempDir = "";
  let settingsFile = "";

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "kismet-profile-settings-"));
    settingsFile = join(tempDir, "settings.json");
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  test("raises cleanupPeriodDays, keeps every other key and backs the file up", async () => {
    const original = JSON.stringify({ model: "opus", hooks: { Stop: [] }, cleanupPeriodDays: 30 });
    await writeFile(settingsFile, original);
    await chmod(settingsFile, 0o600);

    const result = await mergeUserSettings({ settingsFile, cleanupPeriodDays: 365 });

    expect(result).toMatchObject({
      outcome: SettingsMergeOutcome.Written,
      previousCleanupPeriodDays: 30,
    });
    expect(JSON.parse(await readFile(settingsFile, "utf8"))).toEqual({
      model: "opus",
      hooks: { Stop: [] },
      cleanupPeriodDays: 365,
    });
    expect((await stat(settingsFile)).mode & 0o777).toBe(0o600);
    if (result.outcome !== SettingsMergeOutcome.Written || result.backupFile === null) {
      throw new Error("expected a backup");
    }
    expect(await readFile(result.backupFile, "utf8")).toBe(original);
  });

  test("a missing file is created with only the setting", async () => {
    const result = await mergeUserSettings({ settingsFile, cleanupPeriodDays: 365 });

    expect(result).toEqual({
      outcome: SettingsMergeOutcome.Written,
      previousCleanupPeriodDays: null,
      backupFile: null,
    });
    expect(JSON.parse(await readFile(settingsFile, "utf8"))).toEqual({ cleanupPeriodDays: 365 });
  });

  test("a longer retention is never lowered", async () => {
    await writeFile(settingsFile, JSON.stringify({ cleanupPeriodDays: 1000 }));

    expect(await mergeUserSettings({ settingsFile, cleanupPeriodDays: 365 })).toEqual({
      outcome: SettingsMergeOutcome.AlreadySet,
      cleanupPeriodDays: 1000,
    });
  });

  test("a file that is not plain JSON is left untouched and a snippet returned", async () => {
    const commented = '{\n  // my settings\n  "model": "opus",\n}\n';
    await writeFile(settingsFile, commented);

    expect(await mergeUserSettings({ settingsFile, cleanupPeriodDays: 365 })).toEqual({
      outcome: SettingsMergeOutcome.Unparseable,
      snippet: '"cleanupPeriodDays": 365',
    });
    expect(await readFile(settingsFile, "utf8")).toBe(commented);
  });
});
