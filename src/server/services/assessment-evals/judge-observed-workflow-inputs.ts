import { OBSERVED_WORKFLOW_PROMPT_VERSION } from "@/lib/constants/assessment-evals";
import { EvalNoRecordingObservationsError } from "@/lib/errors/assessment-evals";
import { buildObservedWorkflowMessages } from "@/lib/helpers/assessment-evals/build-observed-workflow-messages";
import { observedWorkflowJudgeOutputSchema } from "@/lib/schemas";
import type { EvalJudgement, ObservedWorkflowInputs } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { runEvidenceKeyJudge } from "@/server/services/assessment-evals/run-evidence-key-judge";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type JudgeObservedWorkflowInputsInput = {
  assessmentId: string;
  inputs: ObservedWorkflowInputs;
  /** The cited keys naming no stored observation; the assessment-wide lookup when omitted. */
  findUnresolvedKeys?: (keys: string[]) => Promise<string[]>;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Takes loaded inputs so calibration can judge observations it holds in memory,
// with a resolver that trusts the shown keys since nothing is stored.
/** Judge how a candidate worked from observations already loaded, every claim cited to an `O:` line. */
export async function judgeObservedWorkflowInputs({
  assessmentId,
  inputs,
  findUnresolvedKeys,
  database = db,
}: JudgeObservedWorkflowInputsInput): Promise<EvalJudgement> {
  if (inputs.observations.length === 0) throw new EvalNoRecordingObservationsError();

  return runEvidenceKeyJudge({
    assessmentId,
    schema: observedWorkflowJudgeOutputSchema,
    schemaName: "observed_workflow_eval",
    promptVersion: OBSERVED_WORKFLOW_PROMPT_VERSION,
    evidenceSource: "the screen recording",
    buildMessages: (retry) => buildObservedWorkflowMessages({ inputs, retry }),
    findUnresolvedKeys,
    database,
  });
}
