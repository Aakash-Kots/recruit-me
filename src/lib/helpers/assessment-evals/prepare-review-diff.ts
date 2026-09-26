import { ASSESSMENT_EVAL_MAX_DIFF_CHARS } from "@/lib/constants/assessment-evals";
import { ReviewDiffFileStatus } from "@/lib/enums/assessment-evals";
import { isIgnoredDiffPath } from "@/lib/helpers/diffs/is-ignored-diff-path";
import type {
  PreparedReviewDiff,
  PrepareReviewDiffInput,
  ReviewDiffFile,
  ReviewedDiffFile,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BudgetTally = {
  takenCount: number;
  takenChars: number;
  isSpent: boolean;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Whether a change leaves no written code to judge: a deletion, a pure rename, or no patch lines. */
function hasNothingToJudge(file: ReviewDiffFile): boolean {
  return (
    file.status === ReviewDiffFileStatus.Removed ||
    file.status === ReviewDiffFileStatus.Unchanged ||
    (file.status === ReviewDiffFileStatus.Renamed &&
      file.additions + file.deletions === 0) ||
    file.patch === ""
  );
}

// Once one file does not fit, nothing after it is taken, even a file that
// would: the order is smallest first, so nothing after it is smaller anyway.
/** How many of the ordered files fit the budget whole, and their total size. */
function tallyBudget(files: ReviewedDiffFile[]): BudgetTally {
  return files.reduce<BudgetTally>(
    (tally, file) =>
      tally.isSpent ||
      tally.takenChars + file.patch.length > ASSESSMENT_EVAL_MAX_DIFF_CHARS
        ? { ...tally, isSpent: true }
        : {
            takenCount: tally.takenCount + 1,
            takenChars: tally.takenChars + file.patch.length,
            isSpent: false,
          },
    { takenCount: 0, takenChars: 0, isSpent: false },
  );
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Deterministic, so the judge step re-fetches and re-prepares rather than
// carrying the diff across a step boundary.
/** Split a compare into what the judge reads whole and what it is only told about. */
export function prepareReviewDiff({
  files,
  isFileCapReached,
}: PrepareReviewDiffInput): PreparedReviewDiff {
  const keptFiles = files.filter((file) => !isIgnoredDiffPath(file.path));
  // GitHub omits the patch of a binary or very large file, so it was changed
  // but never shown: listed by name, and counted as unreviewed.
  const unrenderedPaths = keptFiles
    .filter((file) => !hasNothingToJudge(file) && file.patch === null)
    .map((file) => file.path);

  // Smallest first, so one huge file never crowds out many small ones; the
  // path breaks ties so the order is the same on every replay.
  const orderedFiles = keptFiles
    .flatMap((file): ReviewedDiffFile[] =>
      hasNothingToJudge(file) || file.patch === null
        ? []
        : [{ ...file, patch: file.patch }],
    )
    .toSorted(
      (left, right) =>
        left.patch.length - right.patch.length ||
        left.path.localeCompare(right.path),
    );
  const tally = tallyBudget(orderedFiles);
  const unreviewedPaths = [
    ...unrenderedPaths,
    ...orderedFiles.slice(tally.takenCount).map((file) => file.path),
  ];

  return {
    reviewedFiles: orderedFiles.slice(0, tally.takenCount),
    ignoredPaths: files
      .filter((file) => isIgnoredDiffPath(file.path))
      .map((file) => file.path),
    nameOnlyPaths: keptFiles
      .filter((file) => hasNothingToJudge(file) || file.patch === null)
      .map((file) => file.path),
    unreviewedPaths,
    wasTruncated: unreviewedPaths.length > 0 || isFileCapReached,
    reviewedChars: tally.takenChars,
  };
}
