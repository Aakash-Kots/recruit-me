import {
  AssessmentEval,
  AssessmentEvalRunStatus,
} from "@/lib/enums/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not
// assign to a string enum however identical the values are.
/** Read a stored eval back as the enum, defaulting to code quality. */
export function toAssessmentEval(value: string): AssessmentEval {
  return (
    Object.values(AssessmentEval).find((entry) => entry === value) ??
    AssessmentEval.CodeQuality
  );
}

/** Read a stored eval array back as enums in catalog order, deduped. */
export function toAssessmentEvals(values: readonly string[]): AssessmentEval[] {
  return Object.values(AssessmentEval).filter((entry) =>
    values.includes(entry),
  );
}

// Failed rather than an in-flight status, so an unreadable row is never
// mistaken for one a worker still owns.
/** Read a stored run status back as the enum, defaulting to failed. */
export function toAssessmentEvalRunStatus(
  value: string,
): AssessmentEvalRunStatus {
  return (
    Object.values(AssessmentEvalRunStatus).find((entry) => entry === value) ??
    AssessmentEvalRunStatus.Failed
  );
}
