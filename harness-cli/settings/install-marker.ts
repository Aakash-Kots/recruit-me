import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A tiny, non-secret marker beside the hooks, so `status` and `disconnect` know
// which assessment a clone is connected to without parsing the settings file.
const MARKER_RELATIVE = join(".claude", "recruit-me-harness.json");

// /////////////////////////////////////////////
/* Marker */
// /////////////////////////////////////////////

/** Record which assessment a clone is connected to. */
export async function writeInstalledAssessment(
  cwd: string,
  assessmentId: string,
): Promise<void> {
  await mkdir(join(cwd, ".claude"), { recursive: true });
  await writeFile(
    join(cwd, MARKER_RELATIVE),
    `${JSON.stringify({ assessmentId }, null, 2)}\n`,
  );
}

/** The assessment a clone is connected to, or null when it is not connected. */
export async function readInstalledAssessment(
  cwd: string,
): Promise<string | null> {
  try {
    const parsed: unknown = JSON.parse(
      await readFile(join(cwd, MARKER_RELATIVE), "utf8"),
    );
    const id = (parsed as Record<string, unknown>)?.assessmentId;
    return typeof id === "string" ? id : null;
  } catch {
    return null;
  }
}

/** Remove a clone's connection marker on disconnect. */
export async function removeInstalledAssessment(cwd: string): Promise<void> {
  await rm(join(cwd, MARKER_RELATIVE), { force: true });
}

/** The clone-relative path of the connection marker, for git-exclude. */
export function installMarkerRelativePath(): string {
  return MARKER_RELATIVE;
}
