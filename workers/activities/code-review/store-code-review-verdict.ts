import type { CollectedCodeReviewVerdict } from "@/lib/types/code-review";
import { storeCodeReviewVerdict } from "@/server/services/code-review/store-code-review-verdict";
import { toInngestError } from "../assessment-evals/to-inngest-error";

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Write one run's collected verdict through the writer its kind names. */
export async function executeStoreCodeReviewVerdictActivity({
  runId,
  attempt,
  verdict,
}: CollectedCodeReviewVerdict): Promise<void> {
  try {
    await storeCodeReviewVerdict({ runId, attempt, verdict });
  } catch (error) {
    throw toInngestError(error);
  }
}
