import { AgenticCaptureSessionSource } from "@/lib/enums/agentic-profile";
import {
  LocalProjectStatus,
  readLocalProjects,
  readProfileStatus,
  readTranscriptOffsets,
  withProfileLock,
  writeLocalProjects,
  type ProfileConnection,
} from "./profile-state.ts";
import type { ScannedRepository } from "./scan-transcripts.ts";
import { TranscriptUploadOutcome, uploadTranscript } from "./upload-ranges.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The scanned repositories to upload from; only the included ones are touched. */
export type UploadRepositoriesInput = {
  connection: ProfileConnection;
  repositories: readonly ScannedRepository[];
  homeDir: string;
};

/** How an upload run ended. */
export type UploadRepositoriesSummary = {
  /** Transcripts brought level with the server. */
  caughtUpCount: number;
  /** Set when a transcript failed; the run stops there and a rerun resumes. */
  failed: boolean;
  revoked: boolean;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function printProgress(label: string, done: number, total: number): void {
  if (process.stdout.isTTY) process.stdout.write(`\r  ${label}  ${done}/${total} transcripts`);
}

async function markBacklogComplete(projectKey: string): Promise<void> {
  await withProfileLock(async () => {
    const projects = await readLocalProjects();
    const project = projects[projectKey];
    if (project?.status !== LocalProjectStatus.Included) return;
    await writeLocalProjects({ ...projects, [projectKey]: { ...project, backlogComplete: true } });
  });
}

// /////////////////////////////////////////////
/* Upload */
// /////////////////////////////////////////////

// Oldest first, so a run cut short leaves the newest sessions to the next one.
// A failure stops the whole run: it is usually the network, and the offsets
// make the next `sync` resume exactly there.
/** Upload every included repository's transcripts, printing a progress line per repository. */
export async function uploadIncludedRepositories({
  connection,
  repositories,
  homeDir,
}: UploadRepositoriesInput): Promise<UploadRepositoriesSummary> {
  const projects = await readLocalProjects();
  const included = repositories.filter(
    ({ project }) => projects[project.projectKey]?.status === LocalProjectStatus.Included,
  );

  let caughtUpCount = 0;
  for (const { project, transcripts } of included) {
    let done = 0;
    let stopped = false;
    for (const transcript of transcripts) {
      printProgress(project.displayName, done, transcripts.length);
      const outcome = await uploadTranscript({
        connection,
        project,
        transcript,
        source: AgenticCaptureSessionSource.Backfill,
        homeDir,
      });
      if (outcome === TranscriptUploadOutcome.CaughtUp) {
        done += 1;
        caughtUpCount += 1;
        continue;
      }
      stopped = true;
      console.log(`\n  ${project.displayName}: ${describeStop(outcome)}`);
      if (outcome === TranscriptUploadOutcome.Revoked) {
        return { caughtUpCount, failed: false, revoked: true };
      }
      if (outcome === TranscriptUploadOutcome.Failed) {
        return { caughtUpCount, failed: true, revoked: false };
      }
      break;
    }
    if (stopped) continue;
    printProgress(project.displayName, done, transcripts.length);
    console.log(process.stdout.isTTY ? "" : `  ${project.displayName}  ${done} transcripts`);
    await markBacklogComplete(project.projectKey);
  }
  return { caughtUpCount, failed: false, revoked: false };
}

/** Why a transcript stopped short, for the line printed under its repository. */
function describeStop(outcome: TranscriptUploadOutcome): string {
  switch (outcome) {
    case TranscriptUploadOutcome.ProjectNotIncluded:
      return "no longer included; press Keep on the Agentic profile page to resume.";
    case TranscriptUploadOutcome.ProjectExcluded:
      return "excluded on the Agentic profile page; nothing more is uploaded.";
    case TranscriptUploadOutcome.Revoked:
      return "this machine was disconnected on the Agentic profile page.";
    case TranscriptUploadOutcome.Failed:
    case TranscriptUploadOutcome.CaughtUp:
      return "upload failed; run `kismet profile sync` to resume.";
  }
}

/** Source bytes of included repositories not yet acknowledged, from file sizes minus offsets. */
export async function countPendingBytes(
  repositories: readonly ScannedRepository[],
): Promise<number> {
  const [projects, offsets] = await Promise.all([readLocalProjects(), readTranscriptOffsets()]);
  return repositories
    .filter(({ project }) => projects[project.projectKey]?.status === LocalProjectStatus.Included)
    .flatMap(({ transcripts }) => transcripts)
    .reduce(
      (total, transcript) =>
        total + Math.max(0, transcript.sizeBytes - (offsets[transcript.file] ?? 0)),
      0,
    );
}
