import { deleteConnection, readConnection } from "../runtime/connection.ts";
import {
  readInstalledAssessment,
  removeInstalledAssessment,
} from "../settings/install-marker.ts";
import { removeHookSettings } from "../settings/write-hook-settings.ts";
import { flushSpool } from "../spool/flush-spool.ts";
import { withSpoolLock } from "../spool/lock-spool.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RunDisconnectInput = {
  /** The assessment to disconnect, or undefined to read the clone's marker. */
  assessmentId: string | undefined;
};

// /////////////////////////////////////////////
/* Command */
// /////////////////////////////////////////////

// Flushes one last time before tearing down so a final turn is not stranded in
// the spool, then removes the hooks, marker, and stored token for this clone.
/** Remove an assessment's hooks and stored connection after a final flush. */
export async function runDisconnect({
  assessmentId,
}: RunDisconnectInput): Promise<number> {
  const cwd = process.cwd();
  const resolved = assessmentId ?? (await readInstalledAssessment(cwd));
  if (resolved === null) {
    console.error(
      "No connected assessment here. Run this from a connected clone or pass --assessment <id>.",
    );
    return 1;
  }

  const connection = await readConnection(resolved);
  if (connection !== null) {
    await withSpoolLock(resolved, () => flushSpool(connection));
  }

  const removal = await removeHookSettings({ assessmentId: resolved, cwd });
  await removeInstalledAssessment(cwd);
  await deleteConnection(resolved);

  if (!removal.removed) {
    console.log(
      `recruit-me: disconnected. ${removal.settingsFile} was edited after connect; ` +
        "remove the recruit-me hook block from it by hand.",
    );
    return 0;
  }
  console.log("recruit-me: disconnected. Hooks removed and stored token deleted.");
  return 0;
}
