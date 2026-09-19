import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { assessmentPaths } from "./paths.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The last flush outcome, surfaced by `status` so a candidate can see catch-up. */
export type FlushStatusRecord = {
  /** ISO time the last flush that reached the server completed. */
  lastFlushAt: string | null;
  /** HTTP status the last flush attempt received, or null when none answered. */
  lastStatus: number | null;
  /** Why the last batch was dropped rather than retried, when it was. */
  lastDropReason: string | null;
  /** How many lines the last accepted flush drained. */
  lastFlushedCount: number;
};

// /////////////////////////////////////////////
/* Store */
// /////////////////////////////////////////////

/** Read the last flush status, defaulting to an empty record before any flush. */
export async function readStatus(
  assessmentId: string,
): Promise<FlushStatusRecord> {
  const { statusFile } = assessmentPaths(assessmentId);
  const file = Bun.file(statusFile);
  const empty: FlushStatusRecord = {
    lastFlushAt: null,
    lastStatus: null,
    lastDropReason: null,
    lastFlushedCount: 0,
  };
  if (!(await file.exists())) return empty;
  try {
    return { ...empty, ...(JSON.parse(await file.text()) as object) };
  } catch {
    return empty;
  }
}

/** Persist the last flush status for the next `status` run to read. */
export async function writeStatus(
  assessmentId: string,
  record: FlushStatusRecord,
): Promise<void> {
  const { statusFile } = assessmentPaths(assessmentId);
  await mkdir(dirname(statusFile), { recursive: true });
  await writeFile(statusFile, `${JSON.stringify(record, null, 2)}\n`);
}
