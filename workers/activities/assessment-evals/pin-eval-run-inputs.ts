import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { CodeEvalIssuesInputStatus } from "@/lib/enums/eval-incidents";
import { loadCodeEvalIssues } from "@/server/services/assessment-evals/load-code-eval-issues";
import { pinEvalRunInputs } from "@/server/services/assessment-evals/pin-eval-run-inputs";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PinEvalRunInputsActivityInput = {
  runId: string;
  attempt: number;
  assessmentId: string;
  headSha: string;
  sessionRecordId: string;
};

type PinnedEvalRunInputs = {
  /** The Code attempt the run read; null when Code isn't enabled. */
  codeAttempt: number | null;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// Null when the run moved on before the pin, so the workflow stops there.
/** Pin a running Steering run's session record and the Code attempt it reads. */
export async function executePinEvalRunInputsActivity({
  runId,
  attempt,
  assessmentId,
  headSha,
  sessionRecordId,
}: PinEvalRunInputsActivityInput): Promise<PinnedEvalRunInputs | null> {
  try {
    const codeIssues = await loadCodeEvalIssues({ assessmentId, headSha });
    const codeAttempt =
      codeIssues.status === CodeEvalIssuesInputStatus.NotEnabled
        ? null
        : codeIssues.attempt;
    const isPinned = await pinEvalRunInputs({
      runId,
      attempt,
      sessionRecordId,
      upstreamAttempts:
        codeAttempt === null ? {} : { [AssessmentEval.Code]: codeAttempt },
    });
    return isPinned ? { codeAttempt } : null;
  } catch (error) {
    throw toInngestError(error);
  }
}
