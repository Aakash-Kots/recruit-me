import { CODE_EVAL_PROMPT_VERSION } from "@/lib/constants/assessment-evals";
import { CODE_REVIEW_ERROR_TAIL_CHARS } from "@/lib/constants/code-review";
import {
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
} from "@/lib/enums/assessment-evals";
import {
  CodeReviewSlotOutcome,
  CodeReviewSlotVerdictKind,
} from "@/lib/enums/code-review";
import { verifyCodeLineCitations } from "@/lib/helpers/assessment-evals/verify-code-line-citations";
import { clampCodeReviewAnswer } from "@/lib/helpers/code-review/clamp-code-review-answer";
import { toReviewScopeFiles } from "@/lib/helpers/code-review/to-review-scope-files";
import { codeEvalAgentOutputSchema } from "@/lib/schemas";
import type {
  CodeReviewScope,
  CodeReviewSlotVerdict,
  EndedCodeReviewSlotResult,
  ToCodeReviewVerdictInput,
} from "@/lib/types/code-review";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The fixed sentence a failed run stores for each way a slot can fail. */
const FAILED_SLOT_SENTENCES: Record<
  Exclude<
    EndedCodeReviewSlotResult["outcome"],
    CodeReviewSlotOutcome.NotReviewable
  >,
  string
> = {
  [CodeReviewSlotOutcome.TimedOut]: "The code review ran past its time limit.",
  [CodeReviewSlotOutcome.BudgetExhausted]:
    "The code review ran out of its model budget.",
  [CodeReviewSlotOutcome.AgentFailed]:
    "The code reviewer failed before it could answer.",
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The runner's own check only drove its retry; this re-parse and re-verify is
// the one whose answer is stored. It clamps too, since a runner built before
// clamping returns its answer uncut.
/** Decide what one finished slot's result stores: a judgement, a settle, or a failure. */
export function toCodeReviewVerdict({
  result,
  modelId,
  providerSlug,
}: ToCodeReviewVerdictInput): CodeReviewSlotVerdict {
  if (result.outcome === CodeReviewSlotOutcome.NotReviewable) {
    return {
      kind: CodeReviewSlotVerdictKind.Settled,
      settle: {
        status: AssessmentEvalRunStatus.NotAssessable,
        reason: AssessmentEvalSettleReason.NoReviewableFiles,
      },
    };
  }
  if (result.outcome !== CodeReviewSlotOutcome.Completed) {
    const sentence = FAILED_SLOT_SENTENCES[result.outcome];
    return {
      kind: CodeReviewSlotVerdictKind.Failed,
      error: result.error === null ? sentence : `${sentence} ${result.error}`,
    };
  }

  const { report, citedFiles } = result;
  const openedPaths = new Set(report.openedPaths);
  const scope: CodeReviewScope = {
    baseSha: report.mergeBaseSha,
    wasTruncated: report.wasCapped,
    unreviewedPaths: report.scopePaths.filter((path) => !openedPaths.has(path)),
  };
  const provenance = {
    promptVersion: CODE_EVAL_PROMPT_VERSION,
    modelId,
    providerSlug,
  };

  const parsed = codeEvalAgentOutputSchema.safeParse(
    clampCodeReviewAnswer(report.output),
  );
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "answer"}: ${issue.message}`)
      .join("; ");
    return {
      kind: CodeReviewSlotVerdictKind.Judged,
      scope,
      judgement: {
        ...provenance,
        status: AssessmentEvalRunStatus.CitationFailed,
        error:
          `The reviewer's answer did not match the contract: ${issues}`.slice(
            0,
            CODE_REVIEW_ERROR_TAIL_CHARS,
          ),
      },
    };
  }

  const { output, uncitedDimensions } = verifyCodeLineCitations({
    output: parsed.data,
    files: toReviewScopeFiles(citedFiles),
    scopePaths: new Set(report.scopePaths),
  });
  if (uncitedDimensions.length > 0) {
    return {
      kind: CodeReviewSlotVerdictKind.Judged,
      scope,
      judgement: {
        ...provenance,
        status: AssessmentEvalRunStatus.CitationFailed,
        error: `No citation verified against the head for: ${uncitedDimensions.join(", ")}`,
      },
    };
  }

  return {
    kind: CodeReviewSlotVerdictKind.Judged,
    scope,
    judgement: {
      ...provenance,
      status: AssessmentEvalRunStatus.Completed,
      level: output.level,
      summary: output.summary,
      dimensions: output.dimensions,
      strengths: output.strengths,
      concerns: output.concerns,
    },
  };
}
