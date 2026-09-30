import {
  deleteProfileState,
  readProfileConnection,
  readSettingsChanges,
} from "../../profile/profile-state.ts";
import { AgenticApiMethod, callAgenticApi } from "../../runtime/agentic-api.ts";
import { askYesNo } from "../../runtime/ask-question.ts";
import {
  removeUserHooks,
  SettingsRemovalOutcome,
} from "../../settings/merge-user-settings.ts";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STATUS_OK = 200;
const STATUS_UNAUTHORIZED = 401;

// /////////////////////////////////////////////
/* Command */
// /////////////////////////////////////////////

// Local state is kept when the server can't be reached, so a retry still holds
// the token to revoke. Uploaded data stays until it is deleted on the page.
/** Revoke this machine's device token, remove the live-capture hooks and delete the local state. */
export async function runProfileDisconnect(): Promise<number> {
  const connection = await readProfileConnection();
  if (connection === null) {
    await deleteProfileState();
    console.log("kismet: not connected.");
    return 0;
  }
  if (
    process.stdin.isTTY &&
    !(await askYesNo(`Disconnect this machine from ${connection.candidateEmail}?`))
  ) {
    return 0;
  }

  const response = await callAgenticApi({
    apiOrigin: connection.apiOrigin,
    deviceToken: connection.deviceToken,
    method: AgenticApiMethod.Delete,
    path: "/devices/current",
  }).catch(() => null);
  if (response?.status !== STATUS_OK && response?.status !== STATUS_UNAUTHORIZED) {
    console.error(
      `kismet: could not reach ${connection.apiOrigin}. Try again, or revoke this machine on the Agentic profile page.`,
    );
    return 1;
  }

  const settingsChanges = await readSettingsChanges();
  const hookRemoval =
    settingsChanges === null || settingsChanges.hookCommand === null
      ? null
      : await removeUserHooks({ ...settingsChanges, command: settingsChanges.hookCommand });
  await deleteProfileState();
  console.log("kismet: disconnected. Nothing more uploads from this machine.");
  console.log("Uploaded sessions stay on your Agentic profile until you delete them there.");
  if (hookRemoval?.outcome === SettingsRemovalOutcome.Unparseable && settingsChanges !== null) {
    console.log(
      `${settingsChanges.settingsFile} is not plain JSON, so the live-capture hooks were left in it. ` +
        `Remove every hook whose command is:\n  ${settingsChanges.hookCommand}`,
    );
  }
  if (settingsChanges?.raisedCleanupPeriod) {
    const previous =
      settingsChanges.previousCleanupPeriodDays === null
        ? "unset (Claude Code's default of 30 days)"
        : `${settingsChanges.previousCleanupPeriodDays} days`;
    console.log(
      `cleanupPeriodDays stays raised so Claude Code keeps your history. It was ${previous}; ` +
        `edit ${settingsChanges.settingsFile} to restore it.`,
    );
  }
  return 0;
}
