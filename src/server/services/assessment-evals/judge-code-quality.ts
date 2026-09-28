import { eq } from "drizzle-orm";
import {
  ASSESSMENT_EVAL_CITATION_ATTEMPTS,
  ASSESSMENT_EVAL_REASONING_EFFORT,
  ASSESSMENT_EVAL_TIMEOUT_MS,
  CODE_QUALITY_PROMPT_VERSION,
} from "@/lib/constants/assessment-evals";
import { MODEL_ASSESSMENT_EVAL } from "@/lib/constants/models";
import { LlmCallStage } from "@/lib/enums/ai";
import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { buildCodeQualityMessages } from "@/lib/helpers/assessment-evals/build-code-quality-messages";
import { prepareReviewDiff } from "@/lib/helpers/assessment-evals/prepare-review-diff";
import { verifyCodeCitations } from "@/lib/helpers/assessment-evals/verify-code-citations";
import { codeQualityJudgeOutputSchema } from "@/lib/schemas";
import type {
  CodeQualityRetryFeedback,
  EvalJudgement,
} from "@/lib/types/assessment-evals";
import { createStructuredCompletion } from "@/server/ai/structured-completion";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessment, roleAssessment } from "@/server/db/schema";
import { fetchReviewDiff } from "@/server/services/assessment-evals/fetch-review-diff";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type JudgeCodeQualityInput = {
  assessmentId: string;
  headSha: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Judge and verify share one step: the retry needs the model and the prepared
// diff in hand. A pass that leaves any dimension uncited is retried once with
// the bad citations named back; a second miss is citation_failed, not a level.
/** Judge a submission's diff for code quality, every claim cited to the lines it rests on. */
export async function judgeCodeQuality({
  assessmentId,
  headSha,
  database = db,
}: JudgeCodeQualityInput): Promise<EvalJudgement> {
  const [brief] = await database
    .select({ title: roleAssessment.title, body: roleAssessment.body })
    .from(assessment)
    .innerJoin(roleAssessment, eq(roleAssessment.id, assessment.roleAssessmentId))
    .where(eq(assessment.id, assessmentId))
    .limit(1);

  if (brief === undefined) throw new AssessmentNotFoundError();

  const diff = prepareReviewDiff(
    await fetchReviewDiff({ assessmentId, headSha, database }),
  );

  let retry: CodeQualityRetryFeedback | null = null;
  for (let attempt = 1; ; attempt += 1) {
    const completion = await createStructuredCompletion({
      model: MODEL_ASSESSMENT_EVAL,
      schema: codeQualityJudgeOutputSchema,
      schemaName: "code_quality_eval",
      stage: LlmCallStage.AssessmentEval,
      reasoningEffort: ASSESSMENT_EVAL_REASONING_EFFORT,
      timeoutMs: ASSESSMENT_EVAL_TIMEOUT_MS,
      messages: buildCodeQualityMessages({
        briefTitle: brief.title,
        briefBody: brief.body,
        diff,
        retry,
      }),
    });

    const provenance = {
      promptVersion: CODE_QUALITY_PROMPT_VERSION,
      modelId: completion.servingModel,
      providerSlug: completion.servingProvider,
    };
    const { output, rejected, uncitedDimensions } = verifyCodeCitations({
      output: completion.data,
      diff,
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
        error: `No citation verified against the diff for: ${uncitedDimensions.join(", ")}`,
      };
    }

    retry = { rejected, uncitedDimensions };
  }
}
