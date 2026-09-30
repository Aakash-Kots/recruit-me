import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { chmod, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  AGENTIC_HOOK_COMMAND,
  AGENTIC_HOOK_EVENTS,
} from "@/lib/constants/agentic-profile";
import {
  addUserHooks,
  mergeUserSettings,
  profileHookCommand,
  readManagedHooksOnly,
  readUserHookInstalled,
  removeUserHooks,
  SettingsMergeOutcome,
  SettingsRemovalOutcome,
} from "../settings/merge-user-settings.ts";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const COMMAND = "kismet profile hook";

const originalEnv = { ...process.env };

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

describe("addUserHooks and removeUserHooks", () => {
  let tempDir = "";
  let settingsFile = "";

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "kismet-profile-hooks-"));
    settingsFile = join(tempDir, "settings.json");
  });

  afterEach(async () => {
    process.env = { ...originalEnv };
    await rm(tempDir, { recursive: true, force: true });
  });

  test("adds one async group per event beside the candidate's own hooks, and removal restores the file exactly", async () => {
    const ownGroup = { matcher: "", hooks: [{ type: "command", command: "say done" }] };
    const original = {
      model: "opus",
      hooks: { Stop: [ownGroup], PreToolUse: [ownGroup] },
      cleanupPeriodDays: 365,
    };
    await writeFile(settingsFile, JSON.stringify(original));

    const added = await addUserHooks({ settingsFile, command: COMMAND });

    expect(added).toMatchObject({
      outcome: SettingsMergeOutcome.Written,
      createdHookEvents: ["SubagentStop", "SessionEnd"],
      createdHooksKey: false,
    });
    const written = JSON.parse(await readFile(settingsFile, "utf8"));
    expect(written.hooks.Stop).toEqual([
      ownGroup,
      { hooks: [{ type: "command", command: COMMAND, async: true, timeout: 30 }] },
    ]);
    expect(Object.keys(written.hooks).toSorted()).toEqual(
      ["PreToolUse", ...AGENTIC_HOOK_EVENTS].toSorted(),
    );
    expect(await readUserHookInstalled(settingsFile, COMMAND)).toBe(true);
    if (added.outcome !== SettingsMergeOutcome.Written) throw new Error("expected a write");

    expect(await removeUserHooks({ settingsFile, command: COMMAND, ...added })).toMatchObject({
      outcome: SettingsRemovalOutcome.Removed,
    });
    expect(JSON.parse(await readFile(settingsFile, "utf8"))).toEqual(original);
    expect(await readUserHookInstalled(settingsFile, COMMAND)).toBe(false);
  });

  test("an empty event array that was already there survives removal", async () => {
    const original = { model: "opus", hooks: { Stop: [] }, cleanupPeriodDays: 30 };
    await writeFile(settingsFile, JSON.stringify(original));

    const added = await addUserHooks({ settingsFile, command: COMMAND });
    if (added.outcome !== SettingsMergeOutcome.Written) throw new Error("expected a write");
    await removeUserHooks({ settingsFile, command: COMMAND, ...added });

    expect(JSON.parse(await readFile(settingsFile, "utf8"))).toEqual(original);
  });

  test("a hooks key it created is removed with its entries", async () => {
    await writeFile(settingsFile, JSON.stringify({ model: "opus" }));

    const added = await addUserHooks({ settingsFile, command: COMMAND });
    expect(added).toMatchObject({ createdHooksKey: true });
    if (added.outcome !== SettingsMergeOutcome.Written) throw new Error("expected a write");
    await removeUserHooks({ settingsFile, command: COMMAND, ...added });

    expect(JSON.parse(await readFile(settingsFile, "utf8"))).toEqual({ model: "opus" });
  });

  test("a second add changes nothing", async () => {
    await addUserHooks({ settingsFile, command: COMMAND });
    const once = await readFile(settingsFile, "utf8");

    expect(await addUserHooks({ settingsFile, command: COMMAND })).toEqual({
      outcome: SettingsMergeOutcome.AlreadySet,
    });
    expect(await readFile(settingsFile, "utf8")).toBe(once);
  });

  test("a file that is not plain JSON is left untouched by add and remove", async () => {
    const commented = '{\n  // my settings\n  "model": "opus",\n}\n';
    await writeFile(settingsFile, commented);

    const added = await addUserHooks({ settingsFile, command: COMMAND });
    expect(added.outcome).toBe(SettingsMergeOutcome.Unparseable);
    if (added.outcome !== SettingsMergeOutcome.Unparseable) throw new Error("expected a snippet");
    expect(JSON.parse(added.snippet).hooks.SessionEnd[0].hooks[0].command).toBe(COMMAND);
    expect(
      await removeUserHooks({ settingsFile, command: COMMAND, createdHookEvents: [], createdHooksKey: false }),
    ).toEqual({ outcome: SettingsRemovalOutcome.Unparseable });
    expect(await readFile(settingsFile, "utf8")).toBe(commented);
  });

  test("managed settings that allow only managed hooks are detected", async () => {
    const managedFile = join(tempDir, "managed-settings.json");
    expect(await readManagedHooksOnly(managedFile)).toBe(false);
    await writeFile(managedFile, JSON.stringify({ allowManagedHooksOnly: true }));
    expect(await readManagedHooksOnly(managedFile)).toBe(true);
    expect(await readManagedHooksOnly(null)).toBe(false);
  });

  test("a published build runs the pinned npx command, a checkout runs its own entrypoint", () => {
    delete process.env.KISMET_CLI_VERSION;
    expect(profileHookCommand()).toBe(
      `${JSON.stringify(process.execPath)} ${JSON.stringify(join(import.meta.dir, "../main.ts"))} profile hook`,
    );
    process.env.KISMET_CLI_VERSION = "0.3.0";
    expect(profileHookCommand()).toBe(AGENTIC_HOOK_COMMAND);
  });
});
