import { CodeReviewSlotOutcome } from "@/lib/enums/code-review";
import { buildCodeReviewSlotPaths } from "@/lib/helpers/code-review/build-code-review-slot-paths";
import {
  codeReviewCitedFilesSchema,
  codeReviewSlotOutcomeFileSchema,
  codeReviewSlotReportSchema,
} from "@/lib/schemas";
import type { CodeReviewSlotResult, ReviewSandbox } from "@/lib/types/code-review";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadCodeReviewSlotInput = {
  sandbox: ReviewSandbox;
  slotIndex: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A file's JSON, or undefined when it is not JSON at all. */
function parseJsonText(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The runner writes outcome.json last, so its presence means the other files are
// final; anything unreadable after that is the runner's failure, not a wait.
/** One slot's result read back from its files, or null while it is still running. */
export async function readCodeReviewSlot({
  sandbox,
  slotIndex,
}: ReadCodeReviewSlotInput): Promise<CodeReviewSlotResult | null> {
  const paths = buildCodeReviewSlotPaths(slotIndex);
  const outcomeText = await sandbox.readFile(paths.outcomeFile);
  if (outcomeText === null) return null;

  const outcomeFile = codeReviewSlotOutcomeFileSchema.safeParse(parseJsonText(outcomeText));
  if (!outcomeFile.success) {
    return { outcome: CodeReviewSlotOutcome.AgentFailed, error: "The slot's outcome was unreadable" };
  }
  if (outcomeFile.data.outcome !== CodeReviewSlotOutcome.Completed) {
    return { outcome: outcomeFile.data.outcome, error: outcomeFile.data.error };
  }

  const [reportText, citedFilesText] = await Promise.all([
    sandbox.readFile(paths.reportFile),
    sandbox.readFile(paths.citedFilesFile),
  ]);
  const report = codeReviewSlotReportSchema.safeParse(
    reportText === null ? undefined : parseJsonText(reportText),
  );
  const citedFiles = codeReviewCitedFilesSchema.safeParse(
    citedFilesText === null ? undefined : parseJsonText(citedFilesText),
  );
  if (!report.success || !citedFiles.success) {
    return { outcome: CodeReviewSlotOutcome.AgentFailed, error: "The slot's report was unreadable" };
  }

  return {
    outcome: CodeReviewSlotOutcome.Completed,
    report: report.data,
    citedFiles: citedFiles.data,
  };
}
