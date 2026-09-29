import type { z } from "zod/v4";
import {
  ASSESSMENT_EVAL_CITATION_ATTEMPTS,
  ASSESSMENT_EVAL_REASONING_EFFORT,
  ASSESSMENT_EVAL_TIMEOUT_MS,
} from "@/lib/constants/assessment-evals";
import { MODEL_ASSESSMENT_EVAL } from "@/lib/constants/models";
import { LlmCallStage } from "@/lib/enums/ai";
import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import { verifyEvidenceKeyCitations } from "@/lib/helpers/assessment-evals/verify-evidence-key-citations";
import type {
  EvalJudgement,
  EvidenceKeyJudgeMessages,
  EvidenceKeyJudgeOutput,
  EvidenceKeyRetryFeedback,
} from "@/lib/types/assessment-evals";
import { createStructuredCompletion } from "@/server/ai/structured-completion";
import type { DbOrTransaction } from "@/server/db/client";
import { resolveEvalEvidenceKeys } from "@/server/services/assessment-evals/resolve-eval-evidence-keys";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RunEvidenceKeyJudgeInput<TKey extends string> = {
  assessmentId: string;
  schema: z.ZodType<EvidenceKeyJudgeOutput<TKey>>;
  schemaName: string;
  promptVersion: number;
  /** Names what the citations were checked against in a citation-failed error. */
  evidenceSource: string;
  /** Builds the conversation, naming the last attempt's failures on a retry. */
  buildMessages: (
    retry: EvidenceKeyRetryFeedback<TKey> | null,
  ) => EvidenceKeyJudgeMessages;
  /** The cited keys naming no stored evidence; the assessment-wide lookup when omitted. */
  findUnresolvedKeys?: (keys: string[]) => Promise<string[]>;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Only shown keys are looked up, since any other key is rejected whatever the
// database says. A dimension left uncited earns one retry naming what failed.
/** Run an evidence-key judge to a verified judgement, or to citation_failed once its attempts are spent. */
export async function runEvidenceKeyJudge<TKey extends string>({
  assessmentId,
  schema,
  schemaName,
  promptVersion,
  evidenceSource,
  buildMessages,
  findUnresolvedKeys = (keys) => resolveEvalEvidenceKeys({ assessmentId, keys, database }),
  database,
}: RunEvidenceKeyJudgeInput<TKey>): Promise<EvalJudgement> {
  let retry: EvidenceKeyRetryFeedback<TKey> | null = null;
  for (let attempt = 1; ; attempt += 1) {
    const { messages, shownKeys } = buildMessages(retry);
    const completion = await createStructuredCompletion({
      model: MODEL_ASSESSMENT_EVAL,
      schema,
      schemaName,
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
    const unresolvedKeys = await findUnresolvedKeys(citedShownKeys);

    const provenance = {
      promptVersion,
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
        error: `No citation verified against ${evidenceSource} for: ${uncitedDimensions.join(", ")}`,
      };
    }

    retry = { rejected, uncitedDimensions };
  }
}
