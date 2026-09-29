import type { EvalJudgement } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { judgeObservedWorkflowInputs } from "@/server/services/assessment-evals/judge-observed-workflow-inputs";
import { loadObservedWorkflowInputs } from "@/server/services/assessment-evals/load-observed-workflow-inputs";
import { resolveEvalEvidenceKeys } from "@/server/services/assessment-evals/resolve-eval-evidence-keys";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type JudgeObservedWorkflowInput = {
  runId: string;
  assessmentId: string;
  listedWindowCount: number;
  omittedWindowCount: number;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// `O:` keys are only indexes into one run's rows, so they resolve against this run alone.
/** Judge how a candidate worked from the run's stored screen-recording observations. */
export async function judgeObservedWorkflow({
  runId,
  assessmentId,
  listedWindowCount,
  omittedWindowCount,
  database = db,
}: JudgeObservedWorkflowInput): Promise<EvalJudgement> {
  const inputs = await loadObservedWorkflowInputs({
    runId,
    assessmentId,
    listedWindowCount,
    omittedWindowCount,
    database,
  });
  return judgeObservedWorkflowInputs({
    assessmentId,
    inputs,
    findUnresolvedKeys: (keys) =>
      resolveEvalEvidenceKeys({ assessmentId, keys, recordingRunId: runId, database }),
    database,
  });
}
