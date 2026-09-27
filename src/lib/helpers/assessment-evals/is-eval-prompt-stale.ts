import { ASSESSMENT_EVAL_PROMPT_VERSIONS } from "@/lib/constants/assessment-evals";
import type { IsEvalPromptStaleInput } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Whether a run was judged under an older contract than its eval runs today. */
export function isEvalPromptStale({
  eval: assessmentEval,
  promptVersion,
}: IsEvalPromptStaleInput): boolean {
  const currentVersion = ASSESSMENT_EVAL_PROMPT_VERSIONS[assessmentEval];
  if (currentVersion === undefined || promptVersion === null) return false;
  return promptVersion < currentVersion;
}
