import {
  ASSESSMENT_EVAL_PROMPT_VERSIONS,
  INCIDENT_RECORDING_PROMPT_VERSION,
  STEERING_NARRATIVE_PROMPT_VERSION,
} from "@/lib/constants/assessment-evals";
import { CODE_EVAL_PROFILES } from "@/lib/constants/code-eval-profiles";
import type { IsEvalPromptStaleInput } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A missing version is never stale: a Code run from before profiles carries no
// stamp, and a Steering run with nothing observed has no recording version.
/** Whether a run was judged under an older contract, Code profile, or Steering prompt than its eval runs today. */
export function isEvalPromptStale({
  eval: assessmentEval,
  promptVersion,
  narrativePromptVersion,
  recordingPromptVersion,
  codeTaskType,
  profileVersion,
}: IsEvalPromptStaleInput): boolean {
  if (promptVersion === null) return false;
  if (promptVersion < ASSESSMENT_EVAL_PROMPT_VERSIONS[assessmentEval]) {
    return true;
  }
  if (
    narrativePromptVersion !== null &&
    narrativePromptVersion < STEERING_NARRATIVE_PROMPT_VERSION
  ) {
    return true;
  }
  if (
    recordingPromptVersion !== null &&
    recordingPromptVersion < INCIDENT_RECORDING_PROMPT_VERSION
  ) {
    return true;
  }
  if (codeTaskType === null || profileVersion === null) return false;
  return profileVersion < CODE_EVAL_PROFILES[codeTaskType].version;
}
