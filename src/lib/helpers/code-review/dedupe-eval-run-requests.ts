import { AssessmentEval } from "@/lib/enums/assessment-evals";
import type { AssessmentEvalRunRequestedEvent } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The trigger's `if` should already keep other evals out of the batch; this is
// the belt to its braces. A re-run can land beside its superseded attempt, and
// only the newest can still claim.
/** A batch's code-eval requests, one per run at its highest attempt, in first-seen order. */
export function dedupeEvalRunRequests(
  requests: readonly AssessmentEvalRunRequestedEvent[],
): AssessmentEvalRunRequestedEvent[] {
  const codeRequests = requests.filter(
    (request) => request.eval === AssessmentEval.Code,
  );
  // Kept when no other request for the run beats it: a higher attempt, or the
  // same attempt seen earlier.
  return codeRequests.filter((request, index) =>
    codeRequests.every(
      (other, otherIndex) =>
        other.runId !== request.runId ||
        other.attempt < request.attempt ||
        (other.attempt === request.attempt && otherIndex >= index),
    ),
  );
}
