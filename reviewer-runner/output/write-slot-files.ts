import { rename, writeFile } from "node:fs/promises";
import { CodeReviewSlotOutcome } from "@/lib/enums/code-review";
import type { CodeReviewSlotOutcomeFile } from "@/lib/schemas";
import type { CodeReviewSlotPaths, CodeReviewSlotResult } from "@/lib/types/code-review";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WriteSlotFilesInput = {
  paths: CodeReviewSlotPaths;
  result: CodeReviewSlotResult;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Write JSON through a temp file and a rename, so a reader never sees half a file. */
async function writeJsonAtomically(path: string, value: unknown): Promise<void> {
  const temporaryPath = `${path}.tmp`;
  await writeFile(temporaryPath, JSON.stringify(value));
  await rename(temporaryPath, path);
}

// The server polls for outcome.json alone, so it goes last: once it exists,
// every file it points to is complete.
/** Write a slot's answer files, then the outcome that marks the slot finished. */
export async function writeSlotFiles({ paths, result }: WriteSlotFilesInput): Promise<void> {
  if (result.outcome === CodeReviewSlotOutcome.Completed) {
    await writeJsonAtomically(paths.reportFile, result.report);
    await writeJsonAtomically(paths.citedFilesFile, result.citedFiles);
  }
  const outcome: CodeReviewSlotOutcomeFile = {
    outcome: result.outcome,
    error: result.outcome === CodeReviewSlotOutcome.Completed ? null : result.error,
    finishedAt: new Date().toISOString(),
  };
  await writeJsonAtomically(paths.outcomeFile, outcome);
}
