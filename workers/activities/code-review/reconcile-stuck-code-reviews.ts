import type { ReconciledStuckCodeReviews } from "@/lib/types/code-review";
import { reconcileStuckCodeReviews } from "@/server/services/code-review/reconcile-stuck-code-reviews";
import { toInngestError } from "../assessment-evals/to-inngest-error";

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// Returns counts rather than rows: VM ids do not belong in run history.
/** Fail code-quality runs stuck in running and kill the VMs they hold. */
export async function executeReconcileStuckCodeReviewsActivity(): Promise<ReconciledStuckCodeReviews> {
  try {
    return await reconcileStuckCodeReviews();
  } catch (error) {
    throw toInngestError(error);
  }
}
