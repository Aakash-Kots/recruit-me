import { NANO_USD_PER_USD } from "@/lib/constants/ai-keys";
import { ASSESSMENT_EVAL_MAX_COST_NANO_USD } from "@/lib/constants/assessment-evals";
import {
  EVAL_INCIDENT_KIND_LABELS,
  EVAL_INCIDENT_KIND_PLURAL_NOUNS,
} from "@/lib/constants/eval-incidents";
import { SHORT_SHA_LENGTH } from "@/lib/constants/github";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
} from "@/lib/enums/assessment-evals";
import {
  CodeEvalIssuesInputStatus,
  EvalIncidentKind,
} from "@/lib/enums/eval-incidents";
import { isAgentCodeReview } from "@/lib/helpers/assessment-evals/is-agent-code-review";
import { formatUsd } from "@/lib/helpers/common/format-usd";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { StoredEvalRunCoverage } from "@/lib/schemas";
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
/* Constants */
// /////////////////////////////////////////////

const CODE_ISSUES_STATUS_LINES: Record<
  CodeEvalIssuesInputStatus,
  string | null
> = {
  [CodeEvalIssuesInputStatus.Read]: null,
  [CodeEvalIssuesInputStatus.Stale]:
    "Code was re-run since; this read the earlier issues.",
  [CodeEvalIssuesInputStatus.Missing]: "Code had no issues to trace.",
  [CodeEvalIssuesInputStatus.NotEnabled]:
    "Code isn't enabled, so shipped issues aren't checked.",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Each line names a gap in what the judge could read, never a grade.
function describeSteeringCoverage(coverage: StoredEvalRunCoverage): string[] {
  const droppedLines = Object.values(EvalIncidentKind).flatMap((kind) => {
    const dropped = coverage.droppedByKind[kind];
    if (dropped === 0) return [];
    const noun =
      dropped === 1
        ? EVAL_INCIDENT_KIND_LABELS[kind].toLowerCase()
        : EVAL_INCIDENT_KIND_PLURAL_NOUNS[kind];
    return [`+${dropped} more ${noun} not reviewed.`];
  });
  const unrecorded = [
    coverage.unrecordedPromptCount > 0
      ? pluralize(coverage.unrecordedPromptCount, "prompt")
      : null,
    coverage.unrecordedEditCount > 0
      ? pluralize(coverage.unrecordedEditCount, "edit")
      : null,
  ].filter((part) => part !== null);

  return [
    `Judged ${pluralize(coverage.incidentCount, "incident")}.`,
    ...droppedLines,
    coverage.untracedIssueCount > 0
      ? `${pluralize(coverage.untracedIssueCount, "Code issue")} couldn't be traced to who wrote them.`
      : null,
    CODE_ISSUES_STATUS_LINES[coverage.codeIssuesStatus],
    coverage.withoutFootageCount > 0
      ? `${pluralize(coverage.withoutFootageCount, "incident")} judged without footage.`
      : null,
    unrecorded.length === 0
      ? null
      : `${unrecorded.join(" and ")} happened while not recording.`,
    coverage.failedQuoteCount > 0
      ? `${pluralize(coverage.failedQuoteCount, "spoken quote")} couldn't be verified.`
      : null,
    coverage.isCostCapReached
      ? `Stopped at the ${formatUsd(ASSESSMENT_EVAL_MAX_COST_NANO_USD[AssessmentEval.Steering] / NANO_USD_PER_USD)} model cap.`
      : null,
  ].filter((line) => line !== null);
}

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
    case AssessmentEval.Steering: {
      const coverage =
        run.status === AssessmentEvalRunStatus.Completed ? run.coverage : null;
      return coverage === null
        ? { isNarrow: false, lines: [] }
        : {
            isNarrow: coverage.isPartialEvidence,
            lines: describeSteeringCoverage(coverage),
          };
    }
  }
}
