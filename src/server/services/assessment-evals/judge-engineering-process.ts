import { ENGINEERING_PROCESS_PROMPT_VERSION } from "@/lib/constants/assessment-evals";
import { buildEngineeringProcessMessages } from "@/lib/helpers/assessment-evals/build-engineering-process-messages";
import { untimedEngineeringProcessJudgeOutputSchema } from "@/lib/schemas";
import type { EvalJudgement } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { loadEngineeringProcessInputs } from "@/server/services/assessment-evals/load-engineering-process-inputs";
import { runEvidenceKeyJudge } from "@/server/services/assessment-evals/run-evidence-key-judge";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type JudgeEngineeringProcessInput = {
  assessmentId: string;
  /** The submission's SHAs in compare order, capped to the most recent. */
  submissionShas: string[];
  totalCommitCount: number;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Judge and verify share one step, as the code eval does.
/** Judge how a submission's work was run, every claim cited to a commit, pull request or milestone. */
export async function judgeEngineeringProcess({
  assessmentId,
  submissionShas,
  totalCommitCount,
  database = db,
}: JudgeEngineeringProcessInput): Promise<EvalJudgement> {
  const inputs = await loadEngineeringProcessInputs({
    assessmentId,
    submissionShas,
    totalCommitCount,
    database,
  });

  return runEvidenceKeyJudge({
    assessmentId,
    schema: untimedEngineeringProcessJudgeOutputSchema,
    schemaName: "engineering_process_eval",
    promptVersion: ENGINEERING_PROCESS_PROMPT_VERSION,
    evidenceSource: "the history",
    buildMessages: (retry) =>
      buildEngineeringProcessMessages({ inputs, retry }),
    database,
  });
}
