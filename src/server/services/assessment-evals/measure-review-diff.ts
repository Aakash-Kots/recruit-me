import { and, eq } from "drizzle-orm";
import {
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
} from "@/lib/enums/assessment-evals";
import { GithubResourceNotFoundError } from "@/lib/errors/github";
import { prepareReviewDiff } from "@/lib/helpers/assessment-evals/prepare-review-diff";
import type { MeasuredReviewDiff } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalRun } from "@/server/db/schema";
import { fetchReviewDiff } from "@/server/services/assessment-evals/fetch-review-diff";
import { settleEvalRun } from "@/server/services/assessment-evals/settle-eval-run";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MeasureReviewDiffInput = {
  runId: string;
  attempt: number;
  assessmentId: string;
  headSha: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** What a run with nothing to judge hands on. */
const UNREVIEWABLE: MeasuredReviewDiff = {
  isReviewable: false,
  reviewedFileCount: 0,
  reviewedChars: 0,
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Returns counts only, so no diff text crosses a step boundary; the judge
// re-fetches and re-prepares the same compare deterministically.
/** Record what a run's diff covers, settling the run when there is nothing to judge. */
export async function measureReviewDiff({
  runId,
  attempt,
  assessmentId,
  headSha,
  database = db,
}: MeasureReviewDiffInput): Promise<MeasuredReviewDiff> {
  const fetched = await fetchReviewDiff({ assessmentId, headSha, database }).catch(
    (error: unknown) => {
      // Unrelated histories, or a baseline the repository no longer has.
      if (error instanceof GithubResourceNotFoundError) return null;
      throw error;
    },
  );

  if (fetched === null) {
    await settleEvalRun({
      runId,
      attempt,
      status: AssessmentEvalRunStatus.NotAssessable,
      reason: AssessmentEvalSettleReason.CompareUnavailable,
      database,
    });
    return UNREVIEWABLE;
  }

  const prepared = prepareReviewDiff(fetched);

  await database
    .update(assessmentEvalRun)
    .set({
      baseSha: fetched.baseSha,
      wasTruncated: prepared.wasTruncated,
      unreviewedPaths: prepared.unreviewedPaths,
    })
    .where(
      and(
        eq(assessmentEvalRun.id, runId),
        eq(assessmentEvalRun.status, AssessmentEvalRunStatus.Running),
        eq(assessmentEvalRun.attempt, attempt),
      ),
    );

  if (prepared.reviewedFiles.length === 0) {
    await settleEvalRun({
      runId,
      attempt,
      status: AssessmentEvalRunStatus.NotAssessable,
      reason: AssessmentEvalSettleReason.NoReviewableFiles,
      database,
    });
    return UNREVIEWABLE;
  }

  return {
    isReviewable: true,
    reviewedFileCount: prepared.reviewedFiles.length,
    reviewedChars: prepared.reviewedChars,
  };
}
