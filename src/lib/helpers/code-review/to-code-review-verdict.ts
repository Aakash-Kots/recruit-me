import { CODE_EVAL_PROMPT_VERSION } from "@/lib/constants/assessment-evals";
import {
  CODE_REVIEW_ERROR_TAIL_CHARS,
  CODE_REVIEW_OUTPUT_LIMITS,
} from "@/lib/constants/code-review";
import {
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
} from "@/lib/enums/assessment-evals";
import {
  CodeReviewSlotOutcome,
  CodeReviewSlotVerdictKind,
} from "@/lib/enums/code-review";
import { CriterionVerdict } from "@/lib/enums/success-criteria";
import { computeCodeEvalLevel } from "@/lib/helpers/assessment-evals/compute-code-eval-level";
import { resolveCodeEvalProfile } from "@/lib/helpers/assessment-evals/resolve-code-eval-profile";
import { verifyCodeLineCitations } from "@/lib/helpers/assessment-evals/verify-code-line-citations";
import { resolveCodeTaskType } from "@/lib/helpers/assessments/resolve-code-task-type";
import { clampCodeReviewAnswer } from "@/lib/helpers/code-review/clamp-code-review-answer";
import { orderCodeEvalIssues } from "@/lib/helpers/code-review/order-code-eval-issues";
import { readCodeCriterionAnswers } from "@/lib/helpers/code-review/read-code-criterion-answers";
import { toReviewScopeFiles } from "@/lib/helpers/code-review/to-review-scope-files";
import {
  buildCodeEvalAgentOutputSchema,
  type CodeCriterionAnswer,
  type StoredCodeEvalIssue,
  type StoredCriterionVerdict,
  type SuccessCriterionSnapshot,
} from "@/lib/schemas";
import type { StoredEvalFinding } from "@/lib/types/assessment-evals";
import type {
  CodeReviewScope,
  CodeReviewSlotVerdict,
  EndedCodeReviewSlotResult,
  ToCodeReviewVerdictInput,
} from "@/lib/types/code-review";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToStoredCriterionVerdictsInput = {
  successCriteria: SuccessCriterionSnapshot;
  /** The answers after verification, with failed citations dropped. */
  verified: readonly CodeCriterionAnswer[];
  /** Ids answered met or partly met whose citations all failed. */
  uncitedIds: readonly string[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The fixed sentence a failed run stores for each way a slot can fail. */
const FAILED_SLOT_SENTENCES: Record<
  Exclude<
    EndedCodeReviewSlotResult["outcome"],
    CodeReviewSlotOutcome.NotReviewable | CodeReviewSlotOutcome.BudgetExhausted
  >,
  string
> = {
  [CodeReviewSlotOutcome.TimedOut]: "The code review ran past its time limit.",
  [CodeReviewSlotOutcome.AgentFailed]:
    "The code reviewer failed before it could answer.",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Unverified is ours: a claim of met with nothing that checks out, or a
// criterion the reviewer never answered. Either way it is not a missed.
/** One stored verdict per pinned criterion, in pinned order. */
function toStoredCriterionVerdicts({
  successCriteria,
  verified,
  uncitedIds,
}: ToStoredCriterionVerdictsInput): StoredCriterionVerdict[] {
  return successCriteria.map((criterion) => {
    const answer = verified.find((entry) => entry.id === criterion.id);
    if (answer === undefined) {
      return {
        id: criterion.id,
        verdict: CriterionVerdict.Unverified,
        rationale: "",
        citations: [],
      };
    }
    return {
      id: criterion.id,
      verdict: uncitedIds.includes(criterion.id)
        ? CriterionVerdict.Unverified
        : answer.verdict,
      rationale: answer.rationale,
      citations: answer.citations,
    };
  });
}

// Rendered on write, so every concerns reader stays as it is and a run from
// before issues needs no branch.
/** The run's concerns: its top issues' titles and citations, without the cited lines. */
function toConcerns(
  issues: readonly StoredCodeEvalIssue[],
): StoredEvalFinding[] {
  return issues
    .slice(0, CODE_REVIEW_OUTPUT_LIMITS.maxFindings)
    .map(({ title, citations }) => ({
      text: title,
      citations: citations.map(
        ({ headLines: _headLines, ...citation }) => citation,
      ),
    }));
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The runner's own check only drove its retry; this re-parse and re-verify is
// the one whose answer is stored. It clamps too, since a runner built before
// clamping returns its answer uncut, and strips any level the model gave.
/** Decide what one finished slot's result stores: a judgement, a settle, or a failure. */
export function toCodeReviewVerdict({
  result,
  modelId,
  providerSlug,
  successCriteria,
  codeTaskType,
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
  // Spending the cap is a limit we set, not a fault, so it settles like the others.
  if (result.outcome === CodeReviewSlotOutcome.BudgetExhausted) {
    return {
      kind: CodeReviewSlotVerdictKind.Settled,
      settle: {
        status: AssessmentEvalRunStatus.NotAssessable,
        reason: AssessmentEvalSettleReason.CostCapReached,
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
  const profile = resolveCodeEvalProfile(codeTaskType);
  const provenance = {
    promptVersion: CODE_EVAL_PROMPT_VERSION,
    modelId,
    providerSlug,
    codeProfile: {
      codeTaskType: resolveCodeTaskType(codeTaskType),
      profileVersion: profile.version,
    },
  };

  const answer = clampCodeReviewAnswer(report.output);
  const parsed = buildCodeEvalAgentOutputSchema({
    dimensionKeys: profile.dimensions.map((dimension) => dimension.key),
  }).safeParse(answer);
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

  // Criteria are read apart and never fail the run; only dimensions can.
  const { answers } = readCodeCriterionAnswers({
    answer,
    criterionIds: successCriteria?.map((criterion) => criterion.id) ?? [],
  });
  const { output, uncitedDimensions, criteria, uncitedCriteria } =
    verifyCodeLineCitations({
      output: parsed.data,
      criteria: answers,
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

  const issues = orderCodeEvalIssues(output.issues);
  return {
    kind: CodeReviewSlotVerdictKind.Judged,
    scope,
    judgement: {
      ...provenance,
      status: AssessmentEvalRunStatus.Completed,
      level: computeCodeEvalLevel({ dimensions: output.dimensions, profile }),
      summary: output.summary,
      dimensions: output.dimensions,
      strengths: output.strengths,
      concerns: toConcerns(issues),
      issues,
      criteria:
        successCriteria === null
          ? null
          : toStoredCriterionVerdicts({
              successCriteria,
              verified: criteria,
              uncitedIds: uncitedCriteria,
            }),
    },
  };
}
