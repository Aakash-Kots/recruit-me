import {
  SUCCESS_CRITERION_PRIORITIES,
  SUCCESS_CRITERION_PRIORITY_LABELS,
} from "@/lib/constants/success-criteria";
import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import { AssessmentAnswerCardVariant } from "@/lib/enums/assessments";
import { StatusTone } from "@/lib/enums/status";
import {
  CriterionVerdict,
  SuccessCriterionPriority,
} from "@/lib/enums/success-criteria";
import type {
  AssessmentSectionPill,
  DescribeOutcomesInput,
  OutcomeCriterionRow,
  OutcomesReading,
} from "@/lib/types/assessments";
import type { CompletedEvalRunView } from "@/lib/types/assessment-evals";
import type { SuccessCriterionSnapshot } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OutcomeTally = {
  met: number;
  partlyMet: number;
  /** Every row but the not applicable ones. */
  judged: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A criterion the run holds no verdict for (the reviewer skipped it, or the run
// predates criteria) reads as unverified, never as missed.
/** Every pinned criterion beside the run's verdict on it, in pinned order. */
function toOutcomeRows(
  successCriteria: SuccessCriterionSnapshot,
  run: CompletedEvalRunView,
): OutcomeCriterionRow[] {
  return successCriteria.map((criterion) => {
    const verdict = run.criteria?.find((entry) => entry.id === criterion.id);
    return {
      id: criterion.id,
      text: criterion.text,
      priority: criterion.priority,
      verdict: verdict?.verdict ?? CriterionVerdict.Unverified,
      rationale: verdict?.rationale ?? "",
      citations: verdict?.citations ?? [],
    };
  });
}

/** How many of these rows were met or partly met, out of those that applied. */
function tallyOutcomes(rows: readonly OutcomeCriterionRow[]): OutcomeTally {
  return {
    met: rows.filter((row) => row.verdict === CriterionVerdict.Met).length,
    partlyMet: rows.filter((row) => row.verdict === CriterionVerdict.PartlyMet)
      .length,
    judged: rows.filter((row) => row.verdict !== CriterionVerdict.NotApplicable)
      .length,
  };
}

// A priority whose every criterion was not applicable has no denominator, so
// it gets no pill rather than a "0/0".
/** One pill per priority with criteria that applied, such as "Must 4/5 · 1 partly". */
function toPriorityTallies(
  rows: readonly OutcomeCriterionRow[],
): AssessmentSectionPill[] {
  return SUCCESS_CRITERION_PRIORITIES.flatMap((priority) => {
    const tally = tallyOutcomes(
      rows.filter((row) => row.priority === priority),
    );
    if (tally.judged === 0) return [];
    const partly = tally.partlyMet === 0 ? "" : ` · ${tally.partlyMet} partly`;
    return [
      {
        tone: tally.met === tally.judged ? StatusTone.Green : StatusTone.Gray,
        label: `${SUCCESS_CRITERION_PRIORITY_LABELS[priority]} ${tally.met}/${tally.judged}${partly}`,
      },
    ];
  });
}

/** The card for a completed review: musts lead the answer, or every criterion when none are musts. */
function describeGradedOutcomes(
  successCriteria: SuccessCriterionSnapshot,
  run: CompletedEvalRunView,
): OutcomesReading {
  const rows = toOutcomeRows(successCriteria, run);
  const musts = tallyOutcomes(
    rows.filter((row) => row.priority === SuccessCriterionPriority.Must),
  );
  const leading = musts.judged > 0 ? musts : tallyOutcomes(rows);
  const noun = musts.judged > 0 ? "must-haves" : "criteria";
  const isAllMet = leading.met === leading.judged;
  const unverifiedCount = rows.filter(
    (row) => row.verdict === CriterionVerdict.Unverified,
  ).length;

  return {
    variant: AssessmentAnswerCardVariant.Content,
    pill: isAllMet
      ? { tone: StatusTone.Green, label: "Met" }
      : { tone: StatusTone.Amber, label: "Gaps" },
    answer:
      leading.judged === 0
        ? "No criteria applied to this submission"
        : isAllMet
          ? `All ${noun} met`
          : `${leading.met} of ${leading.judged} ${noun} met`,
    tallies: toPriorityTallies(rows),
    footnote:
      unverifiedCount === 0 ? null : `${unverifiedCount} couldn't be verified`,
    rows,
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The review's own error or reason shows, not a generic status note, so a
// recruiter sees why the card is empty; a run that never came says so for good.
/** The Outcomes card's pill and answer, or the one line saying why it has none. */
export function describeOutcomes({
  successCriteria,
  codeRun,
  isStillWorking,
}: DescribeOutcomesInput): OutcomesReading {
  if (successCriteria === null) {
    return {
      variant: AssessmentAnswerCardVariant.Pending,
      pill: { tone: StatusTone.Gray, label: "None set" },
      note: "No success criteria were set for this assessment.",
    };
  }
  if (codeRun === null) {
    return isStillWorking
      ? {
          variant: AssessmentAnswerCardVariant.Pending,
          pill: { tone: StatusTone.Gray, label: "After review" },
          note: "Ready when the code review finishes.",
        }
      : {
          variant: AssessmentAnswerCardVariant.Pending,
          pill: { tone: StatusTone.Gray, label: "Not run" },
          note: "No code review was run.",
        };
  }

  switch (codeRun.status) {
    case AssessmentEvalRunStatus.Pending:
    case AssessmentEvalRunStatus.Running:
      return {
        variant: AssessmentAnswerCardVariant.Pending,
        pill: { tone: StatusTone.Amber, label: "In review" },
        note: "Ready when the code review finishes.",
      };
    case AssessmentEvalRunStatus.CitationFailed:
    case AssessmentEvalRunStatus.Failed:
      return {
        variant: AssessmentAnswerCardVariant.Pending,
        pill: { tone: StatusTone.Red, label: "Review failed" },
        note: codeRun.error,
      };
    case AssessmentEvalRunStatus.Skipped:
    case AssessmentEvalRunStatus.NotAssessable:
      return {
        variant: AssessmentAnswerCardVariant.Pending,
        pill: { tone: StatusTone.Gray, label: "Not assessable" },
        note: codeRun.reason,
      };
    case AssessmentEvalRunStatus.Completed:
      return describeGradedOutcomes(successCriteria, codeRun);
  }
}
