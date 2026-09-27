import { ASSESSMENT_EVAL_MAX_RETRY_REJECTIONS } from "@/lib/constants/assessment-evals";
import { quoteUntrustedText } from "@/lib/helpers/common/quote-untrusted-text";
import type { EvidenceKeyRetryFeedback } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The correction a retry leads with, naming the keys that did not check out. */
export function renderEvidenceKeyRetry(
  retry: EvidenceKeyRetryFeedback<string>,
): string[] {
  const uncited =
    retry.uncitedDimensions.length === 0
      ? []
      : [`Dimensions left with no valid citation: ${retry.uncitedDimensions.join(", ")}.`];
  return [
    "Your previous answer cited keys that do not check out:",
    ...retry.rejected
      .slice(0, ASSESSMENT_EVAL_MAX_RETRY_REJECTIONS)
      .map((entry) => `- ${quoteUntrustedText(entry.key)} · ${entry.reason}`),
    ...uncited,
    "Answer again, citing only keys that open a line below.",
    "",
  ];
}
