import {
  CODE_REVIEW_RECONCILE_CRON,
  CODE_REVIEW_RECONCILE_RETRIES,
} from "@/lib/constants/code-review";
import { executeReconcileStuckCodeReviewsActivity } from "../../activities/code-review/reconcile-stuck-code-reviews";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// The backstop for batches whose own abandon never ran; safe to repeat, since
// it only touches runs long past any live batch.
/** Fail code reviews stuck in running and kill the VMs they still hold. */
export const reconcileStuckCodeReviewsFunction = inngest.createFunction(
  {
    id: "assessment-evals-reconcile-stuck-code-reviews",
    retries: CODE_REVIEW_RECONCILE_RETRIES,
  },
  { cron: CODE_REVIEW_RECONCILE_CRON },
  async ({ step }) => {
    await step.run("reconcile", () =>
      executeReconcileStuckCodeReviewsActivity(),
    );
  },
);
