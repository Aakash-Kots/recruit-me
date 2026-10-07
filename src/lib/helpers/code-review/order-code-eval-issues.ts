import {
  CODE_EVAL_ISSUE_CONFIDENCE_ORDER,
  CODE_EVAL_ISSUE_SEVERITY_ORDER,
} from "@/lib/constants/code-review";
import type { StoredCodeEvalIssue } from "@/lib/schemas";
import type { VerifiedCodeEvalIssue } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Ids follow the stored order, assigned after verification dropped what it
// dropped, so they never have gaps. `toSorted` is stable, which keeps the
// reviewer's own order between issues that tie.
/** Verified issues sorted by severity, then confidence, then the reviewer's order, with ids `I1…In`. */
export function orderCodeEvalIssues(
  issues: readonly VerifiedCodeEvalIssue[],
): StoredCodeEvalIssue[] {
  return issues
    .toSorted(
      (left, right) =>
        CODE_EVAL_ISSUE_SEVERITY_ORDER.indexOf(left.severity) -
          CODE_EVAL_ISSUE_SEVERITY_ORDER.indexOf(right.severity) ||
        CODE_EVAL_ISSUE_CONFIDENCE_ORDER.indexOf(left.confidence) -
          CODE_EVAL_ISSUE_CONFIDENCE_ORDER.indexOf(right.confidence),
    )
    .map((issue, index) => ({ id: `I${index + 1}`, ...issue }));
}
