import { type StructuredPatch, structuredPatch } from "diff";
import { CAPTURE_EDIT_DIFF_MAX_EDIT_LENGTH } from "@/lib/constants/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToContentDiffInput = {
  oldFileName: string;
  newFileName: string;
  before: string;
  after: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Claude Code's own hunks carry three lines of context, so a diff computed here
// matches the ones it reports.
const DIFF_CONTEXT_LINES = 3;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The edit-length cap, unlike a timeout, gives up on the same input every run,
// so the projection never depends on how busy the worker was.
/** Diff two texts of one file the way every projected change is diffed; null past the cap. */
export function toContentDiff({
  oldFileName,
  newFileName,
  before,
  after,
}: ToContentDiffInput): StructuredPatch | null {
  return (
    structuredPatch(
      oldFileName,
      newFileName,
      before,
      after,
      undefined,
      undefined,
      {
        context: DIFF_CONTEXT_LINES,
        maxEditLength: CAPTURE_EDIT_DIFF_MAX_EDIT_LENGTH,
      },
    ) ?? null
  );
}
