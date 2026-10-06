import { and, eq, inArray } from "drizzle-orm";
import {
  toAssessmentEval,
  toAssessmentEvalRunStatus,
} from "@/lib/helpers/assessment-evals/to-assessment-eval";
import { toCodeTaskType } from "@/lib/helpers/assessments/to-code-task-type";
import type { EvalRunLevelRecord } from "@/lib/types/assessment-evals";
import type { DbOrTransaction } from "@/server/db/client";
import { assessment, assessmentEvalRun } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadLatestEvalRunsByAssessmentIdInput = {
  assessmentIds: readonly string[];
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
          codeTaskType: toCodeTaskType(row.codeTaskType),
          profileVersion: row.profileVersion,
        }),
      ),
    ]),
  );
}
