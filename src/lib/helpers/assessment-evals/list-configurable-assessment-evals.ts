import { ASSESSMENT_EVALS_AVAILABLE } from "@/lib/constants/assessment-evals";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { AssessmentFormat } from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListConfigurableAssessmentEvalsInput = {
  format: AssessmentFormat;
  screenRecordingRequired: boolean;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Observed workflow is hidden, not switched off, on an unrecorded setup: issuing
// drops it there anyway, and the stored choice survives turning recording back on.
/** The shipped evals a company can switch for a setup, in catalog order. */
export function listConfigurableAssessmentEvals({
  format,
  screenRecordingRequired,
}: ListConfigurableAssessmentEvalsInput): AssessmentEval[] {
  const isRecorded = format === AssessmentFormat.Timed && screenRecordingRequired;
  return ASSESSMENT_EVALS_AVAILABLE.filter(
    (entry) => isRecorded || entry !== AssessmentEval.ObservedWorkflow,
  );
}
