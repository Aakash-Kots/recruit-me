import { CODE_EVAL_PROFILES } from "@/lib/constants/code-eval-profiles";
import type { CodeTaskType } from "@/lib/enums/assessments";
import { resolveCodeTaskType } from "@/lib/helpers/assessments/resolve-code-task-type";
import type { CodeEvalProfile } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The profile a code task type is graded with today, reading null as General. */
export function resolveCodeEvalProfile(
  codeTaskType: CodeTaskType | null,
): CodeEvalProfile {
  return CODE_EVAL_PROFILES[resolveCodeTaskType(codeTaskType)];
}
