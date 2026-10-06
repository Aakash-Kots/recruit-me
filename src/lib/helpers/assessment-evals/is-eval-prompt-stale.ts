import { ASSESSMENT_EVAL_PROMPT_VERSIONS } from "@/lib/constants/assessment-evals";
import { CODE_EVAL_PROFILES } from "@/lib/constants/code-eval-profiles";
import type { IsEvalPromptStaleInput } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A Code run from before profiles carries no stamp; the prompt version bump
// that brought profiles already marks it stale.
/** Whether a run was judged under an older contract, or an older Code profile, than its eval runs today. */
export function isEvalPromptStale({
  eval: assessmentEval,
  promptVersion,
  codeTaskType,
  profileVersion,
}: IsEvalPromptStaleInput): boolean {
  if (promptVersion === null) return false;
  if (promptVersion < ASSESSMENT_EVAL_PROMPT_VERSIONS[assessmentEval]) {
    return true;
  }
  if (codeTaskType === null || profileVersion === null) return false;
  return profileVersion < CODE_EVAL_PROFILES[codeTaskType].version;
}
