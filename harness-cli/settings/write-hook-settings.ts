import {
  access,
  appendFile,
  mkdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import {
  HARNESS_HOOK_SESSION_END_TIMEOUT_SECONDS,
  HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
} from "@/lib/constants/harness";
import { ClaudeHookEventName, HarnessHookTransport } from "@/lib/enums/harness";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WriteHookSettingsInput = {
  assessmentId: string;
  /** The assessment clone the hooks are installed into. */
  cwd: string;
};

/** The outcome of installing hooks: written, or skipped because a file was already there. */
export type WriteHookSettingsResult =
  | { written: true; settingsFile: string }
  | { written: false; settingsFile: string; settingsJson: string };

/** The outcome of removing hooks: removed, or left because it was not ours. */
export type RemoveHookSettingsResult =
  | { removed: true }
  | { removed: false; settingsFile: string };

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The same split the served script uses: turn-time hooks share one budget and
// SessionEnd gets a tighter one. Only V3-disclosed hooks are registered.
const EVENT_TIMEOUT_SECONDS: Partial<Record<ClaudeHookEventName, number>> = {
  [ClaudeHookEventName.SessionStart]: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
  [ClaudeHookEventName.UserPromptSubmit]: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
  [ClaudeHookEventName.PostToolUse]: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
  [ClaudeHookEventName.PostToolUseFailure]: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
  [ClaudeHookEventName.Stop]: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
  [ClaudeHookEventName.StopFailure]: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
  [ClaudeHookEventName.SessionEnd]: HARNESS_HOOK_SESSION_END_TIMEOUT_SECONDS,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The push token stays out of the command and in the 0600 connection file; the
// hook resolves it from the assessment id, which is not a secret.
function buildCommandSettings(assessmentId: string): string {
  const command = `bunx @recruit-me/harness hook --assessment ${assessmentId}`;
  const hooks = Object.fromEntries(
    Object.entries(EVENT_TIMEOUT_SECONDS).map(([event, timeout]) => [
      event,
      [
        {
          hooks: [
            {
              type: HarnessHookTransport.Command,
              command,
              timeout,
              async: true,
            },
          ],
        },
      ],
    ]),
  );
  return JSON.stringify({ hooks }, null, 2);
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

// Local, never committed: the settings file is a candidate's own machine config,
// so it is added to the repo's exclude list the same way the served script does.
async function gitExclude(cwd: string, relativePath: string): Promise<void> {
  const gitDir = join(cwd, ".git");
  if (!(await pathExists(gitDir))) return;
  const excludeFile = join(gitDir, "info", "exclude");
  await mkdir(join(gitDir, "info"), { recursive: true });
  const existing = await readFile(excludeFile, "utf8").catch(() => "");
  if (existing.split("\n").includes(relativePath)) return;
  const prefix = existing.length > 0 && !existing.endsWith("\n") ? "\n" : "";
  await appendFile(excludeFile, `${prefix}${relativePath}\n`);
}

// /////////////////////////////////////////////
/* Writer */
// /////////////////////////////////////////////

// Never overwrites an existing settings file: a candidate may have their own
// hooks, so a collision returns the JSON to merge by hand instead of clobbering.
/** Install the command hooks into a clone's `.claude/settings.local.json`. */
export async function writeHookSettings({
  assessmentId,
  cwd,
}: WriteHookSettingsInput): Promise<WriteHookSettingsResult> {
  const relativePath = join(".claude", "settings.local.json");
  const settingsFile = join(cwd, relativePath);
  const settingsJson = buildCommandSettings(assessmentId);

  if (await pathExists(settingsFile)) {
    return { written: false, settingsFile, settingsJson };
  }

  await mkdir(join(cwd, ".claude"), { recursive: true });
  await writeFile(settingsFile, `${settingsJson}\n`);
  await gitExclude(cwd, relativePath);
  return { written: true, settingsFile };
}

// Only removes a settings file byte-for-byte identical to what connect wrote, so
// a candidate who has since edited it keeps their file and removes hooks by hand.
/** Remove the hook settings file when it is exactly the one connect installed. */
export async function removeHookSettings({
  assessmentId,
  cwd,
}: WriteHookSettingsInput): Promise<RemoveHookSettingsResult> {
  const settingsFile = join(cwd, ".claude", "settings.local.json");
  const existing = await readFile(settingsFile, "utf8").catch(() => null);
  if (existing === null) return { removed: true };
  if (existing.trim() !== buildCommandSettings(assessmentId).trim()) {
    return { removed: false, settingsFile };
  }
  await rm(settingsFile, { force: true });
  return { removed: true };
}
