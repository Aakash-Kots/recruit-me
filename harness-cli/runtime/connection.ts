import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { assessmentPaths } from "./paths.ts";
import { readTextFile } from "./read-text-file.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** Everything a `hook` or `status` run needs to push one assessment's telemetry. */
export type HarnessConnectionRecord = {
  assessmentId: string;
  pushToken: string;
  apiOrigin: string;
  /** Epoch ms the push token expires, decoded from the token at connect. */
  pushExpiresAt: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function isConnectionRecord(value: unknown): value is HarnessConnectionRecord {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.assessmentId === "string" &&
    typeof record.pushToken === "string" &&
    typeof record.apiOrigin === "string" &&
    typeof record.pushExpiresAt === "number"
  );
}

// /////////////////////////////////////////////
/* Store */
// /////////////////////////////////////////////

// Owner-only permissions because the file holds the push token; the hook command
// carries only the assessment id, so the secret never rides in the settings file.
/** Persist one assessment's connection with 0600 permissions. */
export async function writeConnection(
  record: HarnessConnectionRecord,
): Promise<void> {
  const { connectionFile } = assessmentPaths(record.assessmentId);
  await mkdir(dirname(connectionFile), { recursive: true });
  await writeFile(connectionFile, `${JSON.stringify(record, null, 2)}\n`, {
    mode: 0o600,
  });
}

/** Read one assessment's connection, or null when it was never connected. */
export async function readConnection(
  assessmentId: string,
): Promise<HarnessConnectionRecord | null> {
  const { connectionFile } = assessmentPaths(assessmentId);
  try {
    const text = await readTextFile(connectionFile);
    if (text === null) return null;
    const parsed: unknown = JSON.parse(text);
    return isConnectionRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Remove one assessment's connection file on disconnect. */
export async function deleteConnection(assessmentId: string): Promise<void> {
  const { connectionFile } = assessmentPaths(assessmentId);
  await rm(connectionFile, { force: true });
}
