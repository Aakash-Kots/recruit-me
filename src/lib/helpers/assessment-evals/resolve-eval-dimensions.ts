import {
  AI_COLLABORATION_DIMENSIONS,
  CODE_DIMENSION_DEFINITIONS,
  ENGINEERING_PROCESS_DIMENSIONS,
} from "@/lib/constants/assessment-evals";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { resolveCodeEvalProfile } from "@/lib/helpers/assessment-evals/resolve-code-eval-profile";
import type {
  EvalDimensionDefinition,
  ResolveEvalDimensionsInput,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** An eval's dimensions in display order; Code's come from the task type's profile. */
export function resolveEvalDimensions({
  eval: assessmentEval,
  codeTaskType,
}: ResolveEvalDimensionsInput): readonly EvalDimensionDefinition<string>[] {
  switch (assessmentEval) {
    case AssessmentEval.Code:
      return resolveCodeEvalProfile(codeTaskType).dimensions.map(
        (dimension) => CODE_DIMENSION_DEFINITIONS[dimension.key],
      );
    case AssessmentEval.AiCollaboration:
      return AI_COLLABORATION_DIMENSIONS;
    case AssessmentEval.EngineeringProcess:
      return ENGINEERING_PROCESS_DIMENSIONS;
  }
}
