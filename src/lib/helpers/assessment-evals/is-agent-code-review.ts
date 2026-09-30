import { CODE_QUALITY_FIRST_AGENT_PROMPT_VERSION } from "@/lib/constants/assessment-evals";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import type { AssessmentEvalRunView } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IsAgentCodeReviewInput = {
  eval: AssessmentEval;
  run: AssessmentEvalRunView;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Other evals are already past v1, so the version alone doesn't say which reviewer ran.
/** Whether a run was a code-quality review by the agent reviewer rather than the diff judge. */
export function isAgentCodeReview({ eval: assessmentEval, run }: IsAgentCodeReviewInput): boolean {
  return (
    assessmentEval === AssessmentEval.CodeQuality &&
    run.promptVersion !== null &&
    run.promptVersion >= CODE_QUALITY_FIRST_AGENT_PROMPT_VERSION
  );
}
