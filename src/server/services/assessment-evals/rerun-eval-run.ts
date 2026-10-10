import { and, eq, inArray } from "drizzle-orm";
import { ASSESSMENT_EVAL_RERUNNABLE_STATUSES } from "@/lib/constants/assessment-evals";
import {
  type AssessmentEval,
  AssessmentEvalRunStatus,
} from "@/lib/enums/assessment-evals";
import {
  EvalRunNotFoundError,
  EvalRunNotRerunnableError,
} from "@/lib/errors/assessment-evals";
import { areEvalUpstreamsSettled } from "@/lib/helpers/assessment-evals/are-eval-upstreams-settled";
import {
  toAssessmentEval,
  toAssessmentEvalRunStatus,
} from "@/lib/helpers/assessment-evals/to-assessment-eval";
import { toEvalRunRequestedEvent } from "@/lib/helpers/assessment-evals/to-eval-run-requested-event";
import type { RerunEvalRun } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentEvalRun,
  assessmentEvalRunAttempt,
} from "@/server/db/schema";
import { inngest } from "@/server/inngest";
import { loadEvalChainState } from "@/server/services/assessment-evals/load-eval-chain-state";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RerunEvalRunInput = {
  runId: string;
  database?: DbOrTransaction;
};

type ResetEvalRun = {
  eval: AssessmentEval;
  attempt: number;
  organizationId: string;
  assessmentId: string;
  headSha: string;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The replaced result is copied to the attempt history in the reset's own
// transaction, and the attempt bump makes a late write from the old attempt a no-op.
/** Reset a settled run for another attempt, keeping the result it replaces, and request it once its upstreams settle. */
export async function rerunEvalRun({
  runId,
  database = db,
}: RerunEvalRunInput): Promise<RerunEvalRun> {
  const reset = await database.transaction(
    async (transaction): Promise<ResetEvalRun> => {
      const [row] = await transaction
        .select({
          run: assessmentEvalRun,
          organizationId: assessment.organizationId,
        })
        .from(assessmentEvalRun)
        .innerJoin(
          assessment,
          eq(assessment.id, assessmentEvalRun.assessmentId),
        )
        .where(eq(assessmentEvalRun.id, runId))
        .limit(1);

      if (row === undefined) throw new EvalRunNotFoundError();
      const { run } = row;
      if (
        !ASSESSMENT_EVAL_RERUNNABLE_STATUSES.includes(
          toAssessmentEvalRunStatus(run.status),
        )
      ) {
        throw new EvalRunNotRerunnableError();
      }

      await transaction
        .insert(assessmentEvalRunAttempt)
        .values({
          runId,
          attempt: run.attempt,
          status: run.status,
          level: run.level,
          summary: run.summary,
          dimensions: run.dimensions,
          strengths: run.strengths,
          concerns: run.concerns,
          issues: run.issues,
          criteria: run.criteria,
          promptVersion: run.promptVersion,
          narrativePromptVersion: run.narrativePromptVersion,
          recordingPromptVersion: run.recordingPromptVersion,
          coverage: run.coverage,
          codeTaskType: run.codeTaskType,
          profileVersion: run.profileVersion,
          modelId: run.modelId,
          providerSlug: run.providerSlug,
          costNanoUsd: run.costNanoUsd,
          wasTruncated: run.wasTruncated,
          unreviewedPaths: run.unreviewedPaths,
          error: run.error,
          sessionRecordId: run.sessionRecordId,
          upstreamAttempts: run.upstreamAttempts,
          startedAt: run.startedAt,
          completedAt: run.completedAt,
        })
        .onConflictDoNothing({
          target: [
            assessmentEvalRunAttempt.runId,
            assessmentEvalRunAttempt.attempt,
          ],
        });

      const attempt = run.attempt + 1;
      const [updated] = await transaction
        .update(assessmentEvalRun)
        .set({
          status: AssessmentEvalRunStatus.Pending,
          attempt,
          level: null,
          summary: null,
          dimensions: null,
          strengths: null,
          concerns: null,
          issues: null,
          criteria: null,
          promptVersion: null,
          narrativePromptVersion: null,
          recordingPromptVersion: null,
          coverage: null,
          codeTaskType: null,
          profileVersion: null,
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
          sessionRecordId: null,
          upstreamAttempts: null,
        })
        .where(
          and(
            eq(assessmentEvalRun.id, runId),
            inArray(assessmentEvalRun.status, [
              ...ASSESSMENT_EVAL_RERUNNABLE_STATUSES,
            ]),
            eq(assessmentEvalRun.attempt, run.attempt),
          ),
        )
        .returning({ id: assessmentEvalRun.id });

      // Another caller re-ran it between the read and the reset.
      if (updated === undefined) throw new EvalRunNotRerunnableError();

      return {
        eval: toAssessmentEval(run.eval),
        attempt,
        organizationId: row.organizationId,
        assessmentId: run.assessmentId,
        headSha: run.headSha,
      };
    },
  );

  // Read after the reset commits, so an upstream finishing meanwhile either shows
  // terminal here or finds this run pending in its after-run; the event id dedupes both.
  const state = await loadEvalChainState({
    assessmentId: reset.assessmentId,
    headSha: reset.headSha,
    database,
  });
  if (
    !areEvalUpstreamsSettled({
      eval: reset.eval,
      enabledEvals: state.evals,
      runs: state.runs,
    })
  ) {
    return { runId, attempt: reset.attempt };
  }

  await inngest.send(
    toEvalRunRequestedEvent({
      run: { runId, eval: reset.eval, attempt: reset.attempt },
      organizationId: reset.organizationId,
    }),
  );

  return { runId, attempt: reset.attempt };
}
