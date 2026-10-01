import { SHORT_SHA_LENGTH } from "@/lib/constants/github";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import {
  AssessmentCollectionReason,
  AssessmentFormat,
} from "@/lib/enums/assessments";
import { isAgentCodeReview } from "@/lib/helpers/assessment-evals/is-agent-code-review";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type {
  AssessmentEvalRunView,
  EvalScopeReading,
} from "@/lib/types/assessment-evals";
import type { AssessmentBusinessDetail } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DescribeEvalScopeInput = {
  eval: AssessmentEval;
  run: AssessmentEvalRunView;
  detail: AssessmentBusinessDetail;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Only what the eval actually read goes here, so a reader can tell a low level
// from a narrow view of the work.
/** What part of the submission a run judged, and whether that was too little to trust its level as is. */
export function describeEvalScope({
  eval: assessmentEval,
  run,
  detail,
}: DescribeEvalScopeInput): EvalScopeReading {
  switch (assessmentEval) {
    case AssessmentEval.Code: {
      const isNarrow = run.wasTruncated || run.unreviewedPaths.length > 0;
      const range =
        run.baseSha === null || detail.submissionHeadSha === null
          ? null
          : `${run.baseSha.slice(0, SHORT_SHA_LENGTH)}…${detail.submissionHeadSha.slice(0, SHORT_SHA_LENGTH)}`;
      if (isAgentCodeReview({ eval: assessmentEval, run })) {
        return {
          isNarrow,
          lines: [
            range === null ? null : `Reviewed ${range}.`,
            run.wasTruncated
              ? "The review hit its step or cost limit before finishing."
              : null,
          ].filter((line) => line !== null),
        };
      }
      return {
        isNarrow,
        lines: [
          range === null ? null : `Diffed ${range}.`,
          run.wasTruncated
            ? `The diff was over the review budget, so ${pluralize(run.unreviewedPaths.length, "file")} went unread.`
            : null,
        ].filter((line) => line !== null),
      };
    }
    case AssessmentEval.AiCollaboration:
      return {
        isNarrow: false,
        lines:
          run.judgedSessionCount === null
            ? []
            : [`${pluralize(run.judgedSessionCount, "session")} judged.`],
      };
    case AssessmentEval.EngineeringProcess:
      if (detail.format !== AssessmentFormat.Timed)
        return { isNarrow: false, lines: [] };
      return {
        isNarrow: false,
        lines: [
          detail.collectionReason === AssessmentCollectionReason.TimeExpired
            ? "Timed. The work was collected at time-up."
            : "Timed. The candidate submitted before time-up.",
          detail.afterDeadlineCommitCount === 0
            ? null
            : `${pluralize(detail.afterDeadlineCommitCount, "commit")} after time-up, not evaluated.`,
        ].filter((line) => line !== null),
      };
  }
}
