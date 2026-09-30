import { homedir, hostname } from "node:os";
import { AGENTIC_CLEANUP_PERIOD_DAYS } from "@/lib/constants/agentic-profile";
import { formatByteSize } from "@/lib/helpers/common/format-byte-size";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { readRecord, readString } from "@/lib/helpers/common/read-unknown-field";
import type { AgenticDeviceExchange } from "@/lib/schemas";
import { chooseProjects } from "../../profile/choose-and-announce.ts";
import { describeScan } from "../../profile/choose-projects.ts";
import {
  deleteProfileState,
  LocalProjectStatus,
  readLocalProjects,
  readProfileConnection,
  readSettingsChanges,
  updateProfileStatus,
  withProfileLock,
  writeProfileConnection,
  writeSettingsChanges,
  type ProfileConnection,
  type ProfileSettingsChanges,
} from "../../profile/profile-state.ts";
import { scanTranscripts, type ScannedRepository } from "../../profile/scan-transcripts.ts";
import {
  countPendingBytes,
  uploadIncludedRepositories,
} from "../../profile/upload-repositories.ts";
import { AgenticApiMethod, callAgenticApi } from "../../runtime/agentic-api.ts";
import { askYesNo } from "../../runtime/ask-question.ts";
import { resolveApiOrigin } from "../../runtime/origins.ts";
import { claudeManagedSettingsFile, claudeUserPaths } from "../../runtime/paths.ts";
import {
  addUserHooks,
  mergeUserSettings,
  profileHookCommand,
  readManagedHooksOnly,
  readUserCleanupPeriodDays,
  readUserHookInstalled,
  removeUserHooks,
  SettingsMergeOutcome,
} from "../../settings/merge-user-settings.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RunProfileConnectInput = {
  /** The setup token from the Agentic profile page's connect command. */
  token: string | undefined;
  /** The `--api` override; absent means the env var or the baked-in origin. */
  apiOrigin: string | undefined;
  /** `--keep-history`: raise Claude Code's retention without asking. */
  keepHistory: boolean;
  /** `--hooks`: install the live-capture hooks without asking. */
  hooks: boolean;
};

type ExchangeSetupTokenInput = {
  token: string;
  apiOrigin: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STATUS_OK = 200;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Null when the server refused the token or could not be reached; the message
// is printed here so the command only decides the exit code.
async function exchangeSetupToken({
  token,
  apiOrigin,
}: ExchangeSetupTokenInput): Promise<ProfileConnection | null> {
  const exchange: AgenticDeviceExchange = {
    setupToken: token,
    hostname: hostname() || "unknown",
    platform: process.platform,
    cliVersion: process.env.KISMET_CLI_VERSION ?? "dev",
  };
  const response = await callAgenticApi({
    apiOrigin,
    method: AgenticApiMethod.Post,
    path: "/devices/exchange",
    body: exchange,
  }).catch(() => null);
  if (response === null) {
    console.error(`kismet: could not reach ${apiOrigin}. Check your connection and try again.`);
    return null;
  }
  const grant = readRecord(response.body, "data");
  const deviceToken = readString(grant, "deviceToken");
  const deviceId = readString(grant, "deviceId");
  const candidateEmail = readString(grant, "candidateEmail");
  if (response.status !== STATUS_OK || !deviceToken || !deviceId || !candidateEmail) {
    console.error(
      "kismet: that command has expired or was already used. Generate a new one on the Agentic profile page.",
    );
    return null;
  }
  return {
    deviceToken,
    deviceId,
    apiOrigin,
    candidateEmail,
    connectedAt: new Date().toISOString(),
  };
}

// A reconnect as someone else must not reuse the other account's offsets or
// choices; the same account keeps them, so an interrupted backfill resumes.
async function storeConnection(connection: ProfileConnection): Promise<void> {
  const previous = await readProfileConnection();
  if (previous !== null && previous.candidateEmail !== connection.candidateEmail) {
    await deleteProfileState();
  }
  await writeProfileConnection(connection);
}

// Nothing recorded yet reads as "nothing changed", so each step merges into it.
async function readOrEmptySettingsChanges(settingsFile: string): Promise<ProfileSettingsChanges> {
  return (
    (await readSettingsChanges()) ?? {
      settingsFile,
      raisedCleanupPeriod: false,
      previousCleanupPeriodDays: null,
      backupFile: null,
      hookCommand: null,
      createdHookEvents: [],
      createdHooksKey: false,
    }
  );
}

async function printUploadPreview(repositories: readonly ScannedRepository[]): Promise<void> {
  const projects = await readLocalProjects();
  const included = repositories.filter(
    ({ project }) => projects[project.projectKey]?.status === LocalProjectStatus.Included,
  );
  if (included.length === 0) return;
  console.log("\nTo upload:");
  for (const repository of included) {
    const span = `${formatCalendarDate(repository.firstActivityAt)} – ${formatCalendarDate(repository.lastActivityAt)}`;
    console.log(
      `  ${repository.project.displayName}  ${pluralize(repository.sessionCount, "session")}  ${span}`,
    );
  }
  console.log(
    `${formatByteSize(await countPendingBytes(included))} of transcripts to condense. ` +
      "Tool outputs and file contents stay on this machine.\n",
  );
}

// Claude Code deletes transcripts after 30 days by default; a year keeps a
// pending project's history on disk until the candidate decides on the page.
async function offerKeepHistory(keepHistory: boolean): Promise<void> {
  const { settingsFile } = claudeUserPaths();
  const current = await readUserCleanupPeriodDays(settingsFile);
  if (current !== null && current >= AGENTIC_CLEANUP_PERIOD_DAYS) return;

  const question =
    `Claude Code deletes transcripts after ${current ?? 30} days. ` +
    `Keep them for ${AGENTIC_CLEANUP_PERIOD_DAYS} days (sets cleanupPeriodDays in ${settingsFile})?`;
  if (!keepHistory) {
    if (!process.stdin.isTTY) {
      console.log("kismet: pass --keep-history to keep Claude Code transcripts for a year.");
      return;
    }
    if (!(await askYesNo(question))) return;
  }

  const result = await mergeUserSettings({
    settingsFile,
    cleanupPeriodDays: AGENTIC_CLEANUP_PERIOD_DAYS,
  });
  switch (result.outcome) {
    case SettingsMergeOutcome.Written: {
      // The first raise and the first backup are what disconnect reports, so a
      // reconnect never overwrites them.
      const changes = await readOrEmptySettingsChanges(settingsFile);
      if (!changes.raisedCleanupPeriod) {
        await writeSettingsChanges({
          ...changes,
          raisedCleanupPeriod: true,
          previousCleanupPeriodDays: result.previousCleanupPeriodDays,
          backupFile: changes.backupFile ?? result.backupFile,
        });
      }
      console.log(`kismet: Claude Code now keeps transcripts for ${AGENTIC_CLEANUP_PERIOD_DAYS} days.`);
      return;
    }
    case SettingsMergeOutcome.AlreadySet:
      return;
    case SettingsMergeOutcome.Unparseable:
      console.log(
        `kismet: ${settingsFile} is not plain JSON, so it was left untouched. Add this line to it by hand:\n  ${result.snippet}`,
      );
      return;
  }
}

// User-level hooks upload included projects after every turn; a repository the
// candidate never chose only ever sends its name, for review on the page.
async function offerLiveCapture(hooks: boolean): Promise<void> {
  if (await readManagedHooksOnly(claudeManagedSettingsFile())) {
    console.log(
      "kismet: your organisation's Claude Code policy blocks user hooks, so live capture is off. " +
        "Run `kismet profile sync` to upload new sessions.",
    );
    return;
  }
  const { settingsFile } = claudeUserPaths();
  const command = profileHookCommand();
  if (!hooks && !(await readUserHookInstalled(settingsFile, command))) {
    if (!process.stdin.isTTY) {
      console.log("kismet: pass --hooks to upload new sessions after each Claude Code turn.");
      return;
    }
    const question =
      "Upload new sessions from included projects after each Claude Code turn " +
      `(adds hooks to ${settingsFile})? A new repository only sends its name, for you to review.`;
    if (!(await askYesNo(question))) return;
  }

  const changes = await readOrEmptySettingsChanges(settingsFile);
  // A checkout's command differs from the published one; the old entries go,
  // and what they created stays recorded for disconnect.
  if (changes.hookCommand !== null && changes.hookCommand !== command) {
    await removeUserHooks({
      settingsFile,
      command: changes.hookCommand,
      createdHookEvents: [],
      createdHooksKey: false,
    });
  }
  const result = await addUserHooks({ settingsFile, command });
  switch (result.outcome) {
    case SettingsMergeOutcome.Written:
      await writeSettingsChanges({
        ...changes,
        backupFile: changes.backupFile ?? result.backupFile,
        hookCommand: command,
        createdHookEvents: [...new Set([...changes.createdHookEvents, ...result.createdHookEvents])],
        createdHooksKey: changes.createdHooksKey || result.createdHooksKey,
      });
      console.log("kismet: live capture is on. Included projects upload after each Claude Code turn.");
      return;
    case SettingsMergeOutcome.AlreadySet:
      if (changes.hookCommand !== command) {
        await writeSettingsChanges({ ...changes, hookCommand: command });
      }
      return;
    case SettingsMergeOutcome.Unparseable:
      console.log(
        `kismet: ${settingsFile} is not plain JSON, so it was left untouched. Merge this into it by hand:\n${result.snippet}`,
      );
      return;
  }
}

// /////////////////////////////////////////////
/* Command */
// /////////////////////////////////////////////

// Without a terminal nothing is ticked: a script must never choose which
// repositories leave the machine, so the checklist waits for `sync --choose`.
/** Connect this machine, choose repositories, upload their history and offer to keep it and capture live. */
export async function runProfileConnect({
  token,
  apiOrigin,
  keepHistory,
  hooks,
}: RunProfileConnectInput): Promise<number> {
  if (token === undefined) {
    console.error("Usage: kismet profile connect <token> [--api <origin>] [--keep-history] [--hooks]");
    return 1;
  }
  const connection = await exchangeSetupToken({ token, apiOrigin: resolveApiOrigin(apiOrigin) });
  if (connection === null) return 1;
  await storeConnection(connection);
  // A fresh token supersedes a revoked one, which would otherwise stop every upload.
  await withProfileLock(() => updateProfileStatus({ revoked: false, lastError: null }));
  console.log(`kismet: connected as ${connection.candidateEmail}.`);

  const homeDir = homedir();
  const scan = await scanTranscripts({ projectsDir: claudeUserPaths().projectsDir, homeDir });
  console.log(describeScan(scan));

  if (process.stdin.isTTY && scan.repositories.length > 0) {
    await chooseProjects({ connection, scan });
  } else if (scan.repositories.length > 0) {
    console.log("kismet: no terminal, so no repositories were chosen. Run `kismet profile sync --choose` in a terminal.");
  }

  await printUploadPreview(scan.repositories);
  const summary = await uploadIncludedRepositories({
    connection,
    repositories: scan.repositories,
    homeDir,
  });
  if (summary.revoked) {
    console.error("kismet: this machine was disconnected. Generate a new command on the Agentic profile page.");
    return 1;
  }

  await offerKeepHistory(keepHistory);
  await offerLiveCapture(hooks);
  console.log(
    `\nkismet: uploaded ${pluralize(summary.caughtUpCount, "transcript")}. ` +
      "Review your projects on the Agentic profile page.",
  );
  if (summary.failed) {
    console.error("kismet: some uploads failed; run `kismet profile sync` to resume.");
    return 1;
  }
  return 0;
}
