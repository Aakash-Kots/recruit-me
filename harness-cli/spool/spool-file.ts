import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type {
  AgentTranscriptEntryInput,
  SessionEventInput,
} from "@/lib/schemas";
import { assessmentPaths } from "../runtime/paths.ts";
import { readTextFile } from "../runtime/read-text-file.ts";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** Which half of a telemetry batch one spooled line becomes on flush. */
export enum SpoolLineKind {
  Event = "event",
  Transcript = "transcript",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// The provider session id and working directory ride each line so a flush can
// rebuild the batch's `sessions` entries without re-reading any hook payload.
type SpoolLineBase = {
  providerSessionId: string;
  /** The session's working directory, from the first hook that named it. */
  worktreePath: string | undefined;
};

/** One durable line: a mapped event or a transcript row awaiting its flush. */
export type SpoolLine =
  | (SpoolLineBase & { kind: SpoolLineKind.Event; event: SessionEventInput })
  | (SpoolLineBase & {
      kind: SpoolLineKind.Transcript;
      entry: AgentTranscriptEntryInput;
    });

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function isSpoolLine(value: unknown): value is SpoolLine {
  if (typeof value !== "object" || value === null) return false;
  const line = value as Record<string, unknown>;
  return (
    (line.kind === SpoolLineKind.Event || line.kind === SpoolLineKind.Transcript) &&
    typeof line.providerSessionId === "string"
  );
}

// /////////////////////////////////////////////
/* File */
// /////////////////////////////////////////////

// Append-only so a crash mid-write loses at most the current line and never
// corrupts what already landed. Callers hold the spool lock around this.
/** Append mapped lines to this assessment's spool. */
export async function appendSpoolLines(
  assessmentId: string,
  lines: readonly SpoolLine[],
): Promise<void> {
  if (lines.length === 0) return;
  const { spoolFile } = assessmentPaths(assessmentId);
  await mkdir(dirname(spoolFile), { recursive: true });
  const payload = lines.map((line) => JSON.stringify(line)).join("\n");
  await appendFile(spoolFile, `${payload}\n`);
}

/** Read every spooled line, skipping any the file was truncated mid-write. */
export async function readSpoolLines(assessmentId: string): Promise<SpoolLine[]> {
  const { spoolFile } = assessmentPaths(assessmentId);
  const text = await readTextFile(spoolFile);
  if (text === null) return [];
  const lines: SpoolLine[] = [];
  for (const raw of text.split("\n")) {
    if (raw.trim() === "") continue;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (isSpoolLine(parsed)) lines.push(parsed);
    } catch {
      // A half-written trailing line from a crash is skipped, not fatal.
    }
  }
  return lines;
}

// Rewrites the whole file with the lines a flush did not drain, so an accepted
// batch is removed from the head while later lines keep their order.
/** Replace the spool with the given remaining lines. */
export async function rewriteSpool(
  assessmentId: string,
  remaining: readonly SpoolLine[],
): Promise<void> {
  const { spoolFile } = assessmentPaths(assessmentId);
  await mkdir(dirname(spoolFile), { recursive: true });
  const payload =
    remaining.length === 0
      ? ""
      : `${remaining.map((line) => JSON.stringify(line)).join("\n")}\n`;
  await writeFile(spoolFile, payload);
}
