import { readConnection } from "../runtime/connection.ts";
import { withFileLock } from "../runtime/file-lock.ts";
import { assessmentPaths } from "../runtime/paths.ts";
import { readInstalledAssessment } from "../settings/install-marker.ts";
import { flushSpool } from "../spool/flush-spool.ts";
import { readSpoolLines } from "../spool/spool-file.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RunStatusInput = {
  /** The assessment to report on, or undefined to read the clone's marker. */
  assessmentId: string | undefined;
};

// /////////////////////////////////////////////
/* Command */
// /////////////////////////////////////////////

// Flushes first so the printed depth reflects a catch-up attempt, then reports
// what the connection knows: how much is still queued and how the last push went.
/** Report an assessment's connection, spool depth, and last flush outcome. */
export async function runStatus({
  assessmentId,
}: RunStatusInput): Promise<number> {
  const resolved =
    assessmentId ?? (await readInstalledAssessment(process.cwd()));
  if (resolved === null) {
    console.error(
      "No connected assessment here. Run this from a connected clone or pass --assessment <id>.",
    );
    return 1;
  }

  const connection = await readConnection(resolved);
  if (connection === null) {
    console.error(`No stored connection for assessment ${resolved}.`);
    return 1;
  }

  const { lockFile } = assessmentPaths(resolved);
  const status = await withFileLock({ lockFile }, async () => {
    const result = await flushSpool(connection);
    const depth = (await readSpoolLines(resolved)).length;
    return { result, depth };
  });

  console.log(`assessment:   ${resolved}`);
  console.log(`origin:       ${connection.apiOrigin}`);
  console.log(`queued lines: ${status.depth}`);
  console.log(
    `last flush:   ${status.result.lastFlushAt ?? "never"}` +
      (status.result.lastFlushedCount > 0
        ? ` (${status.result.lastFlushedCount} sent)`
        : ""),
  );
  console.log(
    `last status:  ${status.result.lastStatus ?? "no response"}` +
      (status.result.lastDropReason ? ` — ${status.result.lastDropReason}` : ""),
  );
  return 0;
}
