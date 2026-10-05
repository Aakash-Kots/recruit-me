import { ASSESSMENT_EVAL_MAX_RETRY_REJECTIONS } from "@/lib/constants/assessment-evals";
import { CODE_LINE_CITATION_REJECTION_HINTS } from "@/lib/constants/code-review";
import type {
  CodeReviewRetryFeedback,
  RejectedCodeLineCitation,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One rejected citation as the agent reads it: where, and why in plain words. */
function renderRejection(entry: RejectedCodeLineCitation): string {
  const lines =
    entry.startLine === entry.endLine
      ? `L${entry.startLine}`
      : `L${entry.startLine}–L${entry.endLine}`;
  return `- ${entry.path} ${lines} · ${CODE_LINE_CITATION_REJECTION_HINTS[entry.reason]}`;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Sent in the same session, so the agent keeps what it has read and only
// re-opens files to correct line numbers.
/** The follow-up turn naming what failed in the agent's answer. */
export function buildCodeReviewRetryPrompt(
  feedback: CodeReviewRetryFeedback,
): string {
  const rejected =
    feedback.rejected.length === 0
      ? []
      : [
          "Your answer had citations that do not check out:",
          ...feedback.rejected
            .slice(0, ASSESSMENT_EVAL_MAX_RETRY_REJECTIONS)
            .map(renderRejection),
        ];
  const uncited =
    feedback.uncitedDimensions.length === 0
      ? []
      : [
          `Dimensions left with no valid citation: ${feedback.uncitedDimensions.join(", ")}.`,
        ];
  const uncitedCriteria = feedback.uncitedCriteria.map(
    (id) => `Cite the code for ${id} or mark it missed.`,
  );
  const missingCriteria =
    feedback.missingCriteria.length === 0
      ? []
      : [`Answer ${feedback.missingCriteria.join(", ")}.`];
  const schemaIssues =
    feedback.schemaIssues.length === 0
      ? []
      : [
          "Your answer did not match the required shape:",
          ...feedback.schemaIssues.map((issue) => `- ${issue}`),
        ];

  return [
    ...rejected,
    ...uncited,
    ...uncitedCriteria,
    ...missingCriteria,
    ...schemaIssues,
    "Answer again. You may re-read files to fix line numbers.",
  ].join("\n");
}
