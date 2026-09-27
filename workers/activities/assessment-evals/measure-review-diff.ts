import type { MeasuredReviewDiff } from "@/lib/types/assessment-evals";
import { measureReviewDiff } from "@/server/services/assessment-evals/measure-review-diff";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MeasureReviewDiffActivityInput = {
  runId: string;
  attempt: number;
  assessmentId: string;
  headSha: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Record what a run's diff covers, settling the run when there is nothing to judge. */
export async function executeMeasureReviewDiffActivity({
  runId,
  attempt,
  assessmentId,
  headSha,
}: MeasureReviewDiffActivityInput): Promise<MeasuredReviewDiff> {
  try {
    return await measureReviewDiff({ runId, attempt, assessmentId, headSha });
  } catch (error) {
    throw toInngestError(error);
  }
}
