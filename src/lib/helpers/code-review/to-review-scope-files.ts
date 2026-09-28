import type { CodeReviewCitedFiles } from "@/lib/schemas";
import type { ReviewScopeFile } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** A slot's cited-files record as the map the line-citation verifier reads. */
export function toReviewScopeFiles(
  citedFiles: CodeReviewCitedFiles,
): Map<string, ReviewScopeFile> {
  return new Map(
    Object.entries(citedFiles).map(([path, file]) => [
      path,
      { path, content: file.content, changedRanges: file.changedRanges },
    ]),
  );
}
