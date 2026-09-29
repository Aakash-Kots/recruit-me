import { homedir } from "node:os";
import { formatByteSize } from "@/lib/helpers/common/format-byte-size";
import { readRecord, readString } from "@/lib/helpers/common/read-unknown-field";
import {
  LocalProjectStatus,
  readLocalProjects,
  readProfileConnection,
  readProfileStatus,
  updateProfileStatus,
  withProfileLock,
} from "../../profile/profile-state.ts";
import { scanTranscripts } from "../../profile/scan-transcripts.ts";
import { countPendingBytes } from "../../profile/upload-repositories.ts";
import { AgenticApiMethod, callAgenticApi } from "../../runtime/agentic-api.ts";
import { claudeUserPaths } from "../../runtime/paths.ts";
import { readUserCleanupPeriodDays } from "../../settings/merge-user-settings.ts";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STATUS_OK = 200;
const STATUS_UNAUTHORIZED = 401;

// /////////////////////////////////////////////
/* Command */
// /////////////////////////////////////////////

// Always exits 0: it reports, and a revoked or unreachable server is part of the report.
/** Print this machine's connection, retention setting, last upload and the bytes not yet uploaded. */
export async function runProfileStatus(): Promise<number> {
  const connection = await readProfileConnection();
  if (connection === null) {
    console.log("kismet: not connected. Run `kismet profile connect <token>` to connect.");
    return 0;
  }

  const response = await callAgenticApi({
    apiOrigin: connection.apiOrigin,
    deviceToken: connection.deviceToken,
    method: AgenticApiMethod.Get,
    path: "/me",
  }).catch(() => null);
  if (response?.status === STATUS_UNAUTHORIZED) {
    await withProfileLock(() =>
      updateProfileStatus({ revoked: true, lastServerStatus: STATUS_UNAUTHORIZED }),
    );
  }
  const identity = readRecord(response?.body, "data");
  const consentVersion = readString(identity, "consentVersion");

  const [status, projects, cleanupPeriodDays, scan] = await Promise.all([
    readProfileStatus(),
    readLocalProjects(),
    readUserCleanupPeriodDays(claudeUserPaths().settingsFile),
    scanTranscripts({ projectsDir: claudeUserPaths().projectsDir, homeDir: homedir() }),
  ]);
  const connectionLine = status.revoked
    ? "revoked on the Agentic profile page; run `kismet profile connect` with a new command"
    : response?.status === STATUS_OK
      ? `connected (consent ${consentVersion ?? "unknown"})`
      : `could not reach ${connection.apiOrigin}`;
  const projectCounts = Object.values(LocalProjectStatus)
    .map((localStatus) => ({
      localStatus,
      count: Object.values(projects).filter((project) => project.status === localStatus).length,
    }))
    .filter(({ count }) => count > 0)
    .map(({ localStatus, count }) => `${count} ${localStatus}`)
    .join(", ");

  console.log(
    [
      `Account:        ${connection.candidateEmail}`,
      `Device:         ${connection.deviceId}`,
      `Server:         ${connection.apiOrigin}`,
      `Connection:     ${connectionLine}`,
      `Keeps history:  ${cleanupPeriodDays === null ? "not set (Claude Code default: 30 days)" : `${cleanupPeriodDays} days`}`,
      `Projects:       ${projectCounts || "none chosen"}`,
      `Last upload:    ${status.lastUploadAt ?? "never"}`,
      `Last error:     ${status.lastError ?? "none"}`,
      `Not uploaded:   ${formatByteSize(await countPendingBytes(scan.repositories))}`,
    ].join("\n"),
  );
  return 0;
}
