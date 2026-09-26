import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { assessmentPaths } from "../runtime/paths.ts";
import { readTextFile } from "../runtime/read-text-file.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One prompt's local timing, so a Stop can recover its turn's duration and tool count. */
export type PromptTiming = {
  submittedAtMs: number;
  toolCount: number;
};

// The server seeds ordinals and turn counts from the DB; the CLI has no such
// read-back, so this file is its only source of continuity across hook runs.
/** The per-session counters the mapper needs, keyed by provider session id. */
export type SessionState = {
  /** The next transcript ordinal to assign; advanced past every row spooled. */
  nextOrdinal: number;
  /** Turns completed so far, stamped onto the SessionEnd close event. */
  turnCount: number;
  /** The session's working directory, from the first hook that named it. */
  worktreePath: string | undefined;
  /** Open prompts keyed by prompt_id, cleared when their turn ends. */
  prompts: Record<string, PromptTiming>;
};

/** Every session's state for one assessment, keyed by provider session id. */
export type AssessmentSessions = Record<string, SessionState>;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A fresh session's zeroed counters. */
export function emptySessionState(): SessionState {
  return { nextOrdinal: 0, turnCount: 0, worktreePath: undefined, prompts: {} };
}

// /////////////////////////////////////////////
/* Store */
// /////////////////////////////////////////////

/** Read this assessment's session state, or an empty map before any hook. */
export async function readSessions(
  assessmentId: string,
): Promise<AssessmentSessions> {
  const { sessionsFile } = assessmentPaths(assessmentId);
  try {
    const text = await readTextFile(sessionsFile);
    if (text === null) return {};
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === "object" && parsed !== null
      ? (parsed as AssessmentSessions)
      : {};
  } catch {
    return {};
  }
}

// Written before the spool append so a crash never reuses an ordinal: a gap is
// harmless, a collision loses a row to the server's (session, ordinal) conflict.
/** Persist this assessment's session state. */
export async function writeSessions(
  assessmentId: string,
  sessions: AssessmentSessions,
): Promise<void> {
  const { sessionsFile } = assessmentPaths(assessmentId);
  await mkdir(dirname(sessionsFile), { recursive: true });
  await writeFile(sessionsFile, `${JSON.stringify(sessions, null, 2)}\n`);
}
