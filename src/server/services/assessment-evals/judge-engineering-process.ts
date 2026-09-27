import {
  ASSESSMENT_EVAL_CITATION_ATTEMPTS,
  ASSESSMENT_EVAL_REASONING_EFFORT,
  ASSESSMENT_EVAL_TIMEOUT_MS,
  ENGINEERING_PROCESS_PROMPT_VERSION,
} from "@/lib/constants/assessment-evals";
import { MODEL_ASSESSMENT_EVAL } from "@/lib/constants/models";
import { LlmCallStage } from "@/lib/enums/ai";
import {
  AssessmentEvalRunStatus,
  type EngineeringProcessDimension,
} from "@/lib/enums/assessment-evals";
import { buildEngineeringProcessMessages } from "@/lib/helpers/assessment-evals/build-engineering-process-messages";
import { verifyEvidenceKeyCitations } from "@/lib/helpers/assessment-evals/verify-evidence-key-citations";
import { untimedEngineeringProcessJudgeOutputSchema } from "@/lib/schemas";
import type {
  EvalJudgement,
  EvidenceKeyRetryFeedback,
} from "@/lib/types/assessment-evals";
import { createStructuredCompletion } from "@/server/ai/structured-completion";
import { db, type DbOrTransaction } from "@/server/db/client";
import { loadEngineeringProcessInputs } from "@/server/services/assessment-evals/load-engineering-process-inputs";
import { resolveEvalEvidenceKeys } from "@/server/services/assessment-evals/resolve-eval-evidence-keys";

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

// Judge and verify share one step, as code quality does. Only shown keys are
// looked up, since any other key is rejected whatever the database says.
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

  let retry: EvidenceKeyRetryFeedback<EngineeringProcessDimension> | null = null;
  for (let attempt = 1; ; attempt += 1) {
    const { messages, shownKeys } = buildEngineeringProcessMessages({ inputs, retry });
    const completion = await createStructuredCompletion({
      model: MODEL_ASSESSMENT_EVAL,
      schema: untimedEngineeringProcessJudgeOutputSchema,
      schemaName: "engineering_process_eval",
      stage: LlmCallStage.AssessmentEval,
      reasoningEffort: ASSESSMENT_EVAL_REASONING_EFFORT,
      timeoutMs: ASSESSMENT_EVAL_TIMEOUT_MS,
      messages,
    });

    const citedShownKeys = [
      ...new Set(
        [
          ...completion.data.dimensions,
          ...completion.data.strengths,
          ...completion.data.concerns,
        ].flatMap((item) => item.citations),
      ),
    ].filter((key) => shownKeys.has(key));
    const unresolvedKeys = await resolveEvalEvidenceKeys({
      assessmentId,
      keys: citedShownKeys,
      database,
    });

    const provenance = {
      promptVersion: ENGINEERING_PROCESS_PROMPT_VERSION,
      modelId: completion.servingModel,
      providerSlug: completion.servingProvider,
    };
    const { output, rejected, uncitedDimensions } = verifyEvidenceKeyCitations({
      output: completion.data,
      shownKeys,
      unresolvedKeys: new Set(unresolvedKeys),
    });

    if (uncitedDimensions.length === 0) {
      return {
        ...provenance,
        status: AssessmentEvalRunStatus.Completed,
        level: output.level,
        summary: output.summary,
        dimensions: output.dimensions,
        strengths: output.strengths,
        concerns: output.concerns,
      };
    }

    if (attempt >= ASSESSMENT_EVAL_CITATION_ATTEMPTS) {
      return {
        ...provenance,
        status: AssessmentEvalRunStatus.CitationFailed,
        error: `No citation verified against the history for: ${uncitedDimensions.join(", ")}`,
      };
    }

    retry = { rejected, uncitedDimensions };
  }
}
