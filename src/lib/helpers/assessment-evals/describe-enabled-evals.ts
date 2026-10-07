import { ASSESSMENT_EVAL_CATALOG } from "@/lib/constants/assessment-evals";
import { AssessmentEval } from "@/lib/enums/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Listed in the enum's order rather than as stored, so two sets read the same.
/** A role assessment's enabled evals as one line of labels, or "None". */
export function describeEnabledEvals(enabledEvals: AssessmentEval[]): string {
  const labels = Object.values(AssessmentEval)
    .filter((entry) => enabledEvals.includes(entry))
    .map((entry) => ASSESSMENT_EVAL_CATALOG[entry].label);
  return labels.length === 0 ? "None" : labels.join(", ");
}
