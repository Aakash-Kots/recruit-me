import { readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import {
  AGENTIC_HOOK_LOCK_WAIT_MS,
  AGENTIC_HOOK_TIME_BUDGET_MS,
} from "@/lib/constants/agentic-profile";
import {
  AgenticCaptureProjectStatus,
  AgenticCaptureSessionSource,
} from "@/lib/enums/agentic-profile";
import { agenticProfileHookInputSchema } from "@/lib/schemas";
import { announceProject } from "../../profile/announce-project.ts";
import {
  LocalProjectStatus,
  readLocalProjects,
  readProfileConnection,
  readProfileStatus,
  setBacklogComplete,
  withProfileLock,
  type ProfileConnection,
} from "../../profile/profile-state.ts";
import {
  ProjectKind,
  resolveProject,
  type RepositoryProject,
} from "../../profile/resolve-project.ts";
import {
  readTranscriptHead,
  scanTranscripts,
  toTranscriptAgentId,
  type ScannedTranscript,
} from "../../profile/scan-transcripts.ts";
import { TranscriptUploadOutcome, uploadTranscript } from "../../profile/upload-ranges.ts";
import { readStdin } from "../../runtime/read-stdin.ts";
import { claudeUserPaths } from "../../runtime/paths.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One hook invocation: the raw stdin payload and when the process started. */
export type HandleProfileHookInput = {
  payload: string;
  /** Epoch ms the hook started; the time budget runs from here. */
  startedAtMs: number;
  homeDir: string;
};

type SessionFilesInput = {
  projectsDir: string;
  transcriptPath: string;
  projectRoot: string;
};

type HookUploadInput = {
  connection: ProfileConnection;
  project: RepositoryProject;
  transcripts: readonly ScannedTranscript[];
  source: AgenticCaptureSessionSource;
  homeDir: string;
  deadlineMs: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function parsePayload(payload: string): string | null {
  try {
    const parsed = agenticProfileHookInputSchema.safeParse(JSON.parse(payload));
    return parsed.success ? parsed.data.transcript_path : null;
  } catch {
    return null;
  }
}

async function toScannedTranscript(
  file: string,
  agentId: string,
  projectRoot: string,
): Promise<ScannedTranscript | null> {
  const head = await readTranscriptHead(file, agentId).catch(() => null);
  if (head === null) return null;
  return {
    file,
    claudeSessionId: head.claudeSessionId,
    agentId,
    projectRoot,
    sizeBytes: head.sizeBytes,
    startedAt: head.startedAt,
    modifiedAt: head.modifiedAt,
  };
}

// The main transcript plus every sub-agent file beside it, read the same way a
// backfill scan reads them, so both paths upload the same (session, agent) pairs.
async function listSessionTranscripts({
  projectsDir,
  transcriptPath,
  projectRoot,
}: SessionFilesInput): Promise<ScannedTranscript[]> {
  const main = await toScannedTranscript(transcriptPath, "", projectRoot);
  if (main === null) return [];
  const subagentsDir = join(
    dirname(transcriptPath),
    basename(transcriptPath, ".jsonl"),
    "subagents",
  );
  const names = await readdir(subagentsDir).catch(() => []);
  const subagents = await Promise.all(
    names.map((name) => {
      const file = join(subagentsDir, name);
      const agentId = toTranscriptAgentId(relative(projectsDir, file));
      return agentId === null ? null : toScannedTranscript(file, agentId, projectRoot);
    }),
  );
  return [main, ...subagents.filter((transcript) => transcript !== null)];
}

// Null when every transcript caught up; otherwise why the run stopped.
async function uploadAll({
  transcripts,
  ...input
}: HookUploadInput): Promise<TranscriptUploadOutcome | null> {
  for (const transcript of transcripts) {
    const outcome = await uploadTranscript({
      ...input,
      transcript,
      lockWaitMs: AGENTIC_HOOK_LOCK_WAIT_MS,
    });
    if (outcome !== TranscriptUploadOutcome.CaughtUp) return outcome;
  }
  return null;
}

async function markBacklog(projectKey: string, backlogComplete: boolean): Promise<void> {
  await withProfileLock(() => setBacklogComplete(projectKey, backlogComplete), {
    acquireTimeoutMs: AGENTIC_HOOK_LOCK_WAIT_MS,
  });
}

// /////////////////////////////////////////////
/* Command */
// /////////////////////////////////////////////

// Declined projects make no request at all; any other project a session meets
// is announced by name only and uploads nothing until it is included. After
// Keep, the project's older sessions drain here, oldest first, within the budget.
/** Upload the session a Claude Code hook fired for, then sweep its project's backlog. */
export async function handleProfileHook({
  payload,
  startedAtMs,
  homeDir,
}: HandleProfileHookInput): Promise<void> {
  const transcriptPath = parsePayload(payload);
  if (transcriptPath === null) return;
  const connection = await readProfileConnection();
  if (connection === null || (await readProfileStatus()).revoked) return;

  const { projectsDir } = claudeUserPaths();
  const file = resolve(transcriptPath);
  if (toTranscriptAgentId(relative(projectsDir, file)) !== "") return;
  const head = await readTranscriptHead(file, "").catch(() => null);
  if (head === null) return;
  const project = await resolveProject({ cwd: head.cwd, homeDir });
  if (project.kind !== ProjectKind.Repository) return;

  const deadlineMs = startedAtMs + AGENTIC_HOOK_TIME_BUDGET_MS;
  const localStatus = (await readLocalProjects())[project.projectKey]?.status;
  if (localStatus === LocalProjectStatus.Declined) return;
  if (localStatus !== LocalProjectStatus.Included) {
    const announced = await announceProject({
      connection,
      project,
      source: AgenticCaptureSessionSource.Live,
      deadlineMs,
    });
    if (announced !== AgenticCaptureProjectStatus.Included) return;
    // A project kept again after an exclusion can carry a stale complete flag.
    await markBacklog(project.projectKey, false);
  }

  const session = await listSessionTranscripts({
    projectsDir,
    transcriptPath: file,
    projectRoot: project.root,
  });
  const upload = { connection, project, homeDir, deadlineMs };
  const stopped = await uploadAll({
    ...upload,
    transcripts: session,
    source: AgenticCaptureSessionSource.Live,
  });
  if (stopped === TranscriptUploadOutcome.Failed || stopped === TranscriptUploadOutcome.Deferred) {
    // Left for the next hook in this project to sweep up, as history.
    await markBacklog(project.projectKey, false);
    return;
  }
  if (stopped !== null) return;
  if ((await readLocalProjects())[project.projectKey]?.backlogComplete !== false) return;

  const scan = await scanTranscripts({ projectsDir, homeDir });
  const sessionFiles = new Set(session.map((transcript) => transcript.file));
  const backlog = (
    scan.repositories.find((repository) => repository.project.projectKey === project.projectKey)
      ?.transcripts ?? []
  ).filter((transcript) => !sessionFiles.has(transcript.file));
  const backlogStopped = await uploadAll({
    ...upload,
    transcripts: backlog,
    source: AgenticCaptureSessionSource.Backfill,
  });
  if (backlogStopped === null) await markBacklog(project.projectKey, true);
}

// Never prints and never throws: a hook's output lands in the candidate's
// session, and a failed upload is resumed by the next hook or `profile sync`.
/** Run the profile hook on the event Claude Code pipes to stdin. */
export async function runProfileHook(): Promise<void> {
  const startedAtMs = Date.now();
  await readStdin()
    .then((payload) => handleProfileHook({ payload, startedAtMs, homeDir: homedir() }))
    .catch(() => undefined);
}
