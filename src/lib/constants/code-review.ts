import { MODEL_ASSESSMENT_EVAL } from "@/lib/constants/models";
import { AssessmentEval } from "@/lib/enums/assessment-evals";

// /////////////////////////////////////////////
/* Model proxy */
// /////////////////////////////////////////////

// Checked before each call is forwarded, so concurrent calls can overshoot by one
// completion; the cap bounds a leaked token, not the bill to the cent.
/** The most one agentic code review may spend on the model, in nano-USD ($1). */
export const CODE_REVIEW_MAX_COST_NANO_USD = 1_000_000_000;

/** The evals whose running runs may call the model proxy. */
export const EVAL_MODEL_PROXY_EVALS: readonly AssessmentEval[] = [
  AssessmentEval.CodeQuality,
];

/** The models the proxy forwards; anything else is config drift and refused. */
export const EVAL_MODEL_PROXY_MODELS: readonly string[] = [MODEL_ASSESSMENT_EVAL];
