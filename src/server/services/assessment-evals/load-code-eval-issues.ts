import { and, eq } from "drizzle-orm";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
} from "@/lib/enums/assessment-evals";
import { CodeEvalIssuesInputStatus } from "@/lib/enums/eval-incidents";
import type { CodeEvalIssuesInput } from "@/lib/types/eval-incidents";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalRun } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadCodeEvalIssuesInput = {
  assessmentId: string;
  headSha: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A completed run from before issues were stored is stale; any other status,
// a citation failure included, left no issues to read.
/** Read the issues the Code run on the same head stored, with the attempt they came from. */
export async function loadCodeEvalIssues({
  assessmentId,
  headSha,
  database = db,
}: LoadCodeEvalIssuesInput): Promise<CodeEvalIssuesInput> {
  const [run] = await database
    .select({
      status: assessmentEvalRun.status,
      attempt: assessmentEvalRun.attempt,
      issues: assessmentEvalRun.issues,
    })
    .from(assessmentEvalRun)
    .where(
      and(
        eq(assessmentEvalRun.assessmentId, assessmentId),
        eq(assessmentEvalRun.eval, AssessmentEval.Code),
        eq(assessmentEvalRun.headSha, headSha),
      ),
    )
    .limit(1);

  if (run === undefined) return { status: CodeEvalIssuesInputStatus.NotEnabled };
  if (run.status !== AssessmentEvalRunStatus.Completed) {
    return { status: CodeEvalIssuesInputStatus.Missing, attempt: run.attempt };
  }
  return run.issues === null
    ? { status: CodeEvalIssuesInputStatus.Stale, attempt: run.attempt }
    : {
        status: CodeEvalIssuesInputStatus.Read,
        attempt: run.attempt,
        issues: run.issues,
      };
}
