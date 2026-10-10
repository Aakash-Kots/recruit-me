import { and, eq, inArray } from "drizzle-orm";
import { ASSESSMENT_EVAL_TERMINAL_STATUSES } from "@/lib/constants/assessment-evals";
import { INNGEST_EVENT_ASSESSMENT_EVAL_RUN_FINISHED } from "@/lib/constants/inngest-events";
import {
  toAssessmentEval,
  toAssessmentEvalRunStatus,
} from "@/lib/helpers/assessment-evals/to-assessment-eval";
import { toCodeTaskType } from "@/lib/helpers/assessments/to-code-task-type";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import type { EvalRunLevelRecord } from "@/lib/types/assessment-evals";
import type { DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentEvalRun,
  roleAssessment,
} from "@/server/db/schema";
import { inngest } from "@/server/inngest";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadLatestEvalRunsByAssessmentIdInput = {
  assessmentIds: readonly string[];
  database: DbOrTransaction;
};

type LoadAssessmentBriefInput = {
  assessmentId: string;
  database: DbOrTransaction;
};

type AnnounceEvalRunFinishedInput = {
  runId: string;
  attempt: number;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Joined on the collected head, so a run left over from an earlier head never
// stands in for the submission. An assessment with no runs has no entry.
/** Each assessment's runs on its submitted head, keyed by assessment id. */
export async function readLatestEvalRunsByAssessmentId({
  assessmentIds,
  database,
}: ReadLatestEvalRunsByAssessmentIdInput): Promise<
  Map<string, EvalRunLevelRecord[]>
> {
  if (assessmentIds.length === 0) return new Map();

  const rows = await database
    .select({
      assessmentId: assessmentEvalRun.assessmentId,
      eval: assessmentEvalRun.eval,
      status: assessmentEvalRun.status,
      level: assessmentEvalRun.level,
      promptVersion: assessmentEvalRun.promptVersion,
      narrativePromptVersion: assessmentEvalRun.narrativePromptVersion,
      recordingPromptVersion: assessmentEvalRun.recordingPromptVersion,
      codeTaskType: assessmentEvalRun.codeTaskType,
      profileVersion: assessmentEvalRun.profileVersion,
    })
    .from(assessmentEvalRun)
    .innerJoin(
      assessment,
      and(
        eq(assessment.id, assessmentEvalRun.assessmentId),
        eq(assessment.submissionHeadSha, assessmentEvalRun.headSha),
      ),
    )
    .where(inArray(assessmentEvalRun.assessmentId, [...assessmentIds]));

  const rowsByAssessmentId = Map.groupBy(rows, (row) => row.assessmentId);
  return new Map(
    [...rowsByAssessmentId].map(([assessmentId, runRows]) => [
      assessmentId,
      runRows.map(
        (row): EvalRunLevelRecord => ({
          eval: toAssessmentEval(row.eval),
          status: toAssessmentEvalRunStatus(row.status),
          level: row.level,
          promptVersion: row.promptVersion,
          narrativePromptVersion: row.narrativePromptVersion,
          recordingPromptVersion: row.recordingPromptVersion,
          codeTaskType: toCodeTaskType(row.codeTaskType),
          profileVersion: row.profileVersion,
        }),
      ),
    ]),
  );
}

// Reads the row back, so a retried writer whose guarded update matched nothing
// still re-announces, deduped by the event id. Call it only once the write commits.
/** Announce that a run reached a terminal status, if it still stands terminal at this attempt. */
export async function announceEvalRunFinished({
  runId,
  attempt,
  database,
}: AnnounceEvalRunFinishedInput): Promise<void> {
  const [row] = await database
    .select({
      assessmentId: assessmentEvalRun.assessmentId,
      eval: assessmentEvalRun.eval,
      headSha: assessmentEvalRun.headSha,
      attempt: assessmentEvalRun.attempt,
      status: assessmentEvalRun.status,
    })
    .from(assessmentEvalRun)
    .where(eq(assessmentEvalRun.id, runId))
    .limit(1);
  if (row === undefined || row.attempt !== attempt) return;

  const status = toAssessmentEvalRunStatus(row.status);
  if (!ASSESSMENT_EVAL_TERMINAL_STATUSES.includes(status)) return;

  await inngest.send({
    id: `eval-run-finished-${runId}-${attempt}`,
    name: INNGEST_EVENT_ASSESSMENT_EVAL_RUN_FINISHED,
    data: {
      runId,
      assessmentId: row.assessmentId,
      eval: toAssessmentEval(row.eval),
      headSha: row.headSha,
      attempt,
      status,
    },
  });
}

/** The brief an assessment was issued from, as the candidate read it. */
export async function loadAssessmentBrief({
  assessmentId,
  database,
}: LoadAssessmentBriefInput): Promise<string> {
  const [row] = await database
    .select({ body: roleAssessment.body })
    .from(assessment)
    .innerJoin(
      roleAssessment,
      eq(roleAssessment.id, assessment.roleAssessmentId),
    )
    .where(eq(assessment.id, assessmentId))
    .limit(1);
  if (row === undefined) throw new AssessmentNotFoundError();
  return row.body;
}
