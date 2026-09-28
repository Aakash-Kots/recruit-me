import { and, eq } from "drizzle-orm";
import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import type { CodeReviewScope } from "@/lib/types/code-review";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalRun } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordCodeReviewScopeInput = {
  runId: string;
  attempt: number;
  scope: CodeReviewScope;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Record what an agent review covered on its running run, before the judgement is stored. */
export async function recordCodeReviewScope({
  runId,
  attempt,
  scope,
  database = db,
}: RecordCodeReviewScopeInput): Promise<void> {
  await database
    .update(assessmentEvalRun)
    .set({
      baseSha: scope.baseSha,
      wasTruncated: scope.wasTruncated,
      unreviewedPaths: scope.unreviewedPaths,
    })
    .where(
      and(
        eq(assessmentEvalRun.id, runId),
        eq(assessmentEvalRun.status, AssessmentEvalRunStatus.Running),
        eq(assessmentEvalRun.attempt, attempt),
      ),
    );
}
