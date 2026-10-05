import { and, eq, inArray } from "drizzle-orm";
import { ASSESSMENT_EVAL_RERUNNABLE_STATUSES } from "@/lib/constants/assessment-evals";
import { INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED } from "@/lib/constants/inngest-events";
import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import {
  EvalRunNotFoundError,
  EvalRunNotRerunnableError,
} from "@/lib/errors/assessment-evals";
import {
  toAssessmentEval,
  toAssessmentEvalRunStatus,
} from "@/lib/helpers/assessment-evals/to-assessment-eval";
import type { RerunEvalRun } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessment, assessmentEvalRun } from "@/server/db/schema";
import { inngest } from "@/server/inngest";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RerunEvalRunInput = {
  runId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Only the latest attempt is kept: the reset clears the previous result, and the
// attempt bump makes a late store or failure from the old attempt a no-op.
/** Reset a settled run for another attempt and request it. */
export async function rerunEvalRun({
  runId,
  database = db,
}: RerunEvalRunInput): Promise<RerunEvalRun> {
  const [row] = await database
    .select({
      eval: assessmentEvalRun.eval,
      status: assessmentEvalRun.status,
      attempt: assessmentEvalRun.attempt,
      organizationId: assessment.organizationId,
    })
    .from(assessmentEvalRun)
    .innerJoin(assessment, eq(assessment.id, assessmentEvalRun.assessmentId))
    .where(eq(assessmentEvalRun.id, runId))
    .limit(1);

  if (row === undefined) throw new EvalRunNotFoundError();
  if (
    !ASSESSMENT_EVAL_RERUNNABLE_STATUSES.includes(
      toAssessmentEvalRunStatus(row.status),
    )
  ) {
    throw new EvalRunNotRerunnableError();
  }

  const attempt = row.attempt + 1;
  const [reset] = await database
    .update(assessmentEvalRun)
    .set({
      status: AssessmentEvalRunStatus.Pending,
      attempt,
      level: null,
      summary: null,
      dimensions: null,
      strengths: null,
      concerns: null,
      criteria: null,
      modelId: null,
      providerSlug: null,
      error: null,
      startedAt: null,
      completedAt: null,
      baseSha: null,
      wasTruncated: false,
      unreviewedPaths: [],
      // A re-run is a deliberate human action, so it gets a fresh model cap;
      // llm_usage keeps the previous attempt's spend.
      tokenHash: null,
      costNanoUsd: 0,
      providerSandboxId: null,
    })
    .where(
      and(
        eq(assessmentEvalRun.id, runId),
        inArray(assessmentEvalRun.status, [
          ...ASSESSMENT_EVAL_RERUNNABLE_STATUSES,
        ]),
        eq(assessmentEvalRun.attempt, row.attempt),
      ),
    )
    .returning({ id: assessmentEvalRun.id });

  // Another caller re-ran it between the read and the reset.
  if (reset === undefined) throw new EvalRunNotRerunnableError();

  await inngest.send({
    id: `eval-run-${runId}-${attempt}`,
    name: INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED,
    data: {
      runId,
      eval: toAssessmentEval(row.eval),
      organizationId: row.organizationId,
      attempt,
    },
  });

  return { runId, attempt };
}
