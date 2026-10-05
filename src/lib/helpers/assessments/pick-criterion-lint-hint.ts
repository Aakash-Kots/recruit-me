import { SUCCESS_CRITERION_LINT_MESSAGES } from "@/lib/constants/success-criteria";
import { lintSuccessCriterion } from "@/lib/helpers/assessments/lint-success-criterion";
import type {
  CriterionLintHint,
  PickCriterionLintHintInput,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The model's flag wins only while it still describes the row: any edit since
// Suggest makes it stale, and the local lint speaks for the new text.
/** The one hint a criterion row shows, or null when neither lint fires. */
export function pickCriterionLintHint({
  text,
  modelFlag,
}: PickCriterionLintHintInput): CriterionLintHint | null {
  if (modelFlag !== null && modelFlag.sentText === text) {
    const { kind, message, rewrite } = modelFlag.flag;
    return { kind, message, rewrite };
  }

  const kind = lintSuccessCriterion(text);
  if (kind === null) return null;
  return {
    kind,
    message: SUCCESS_CRITERION_LINT_MESSAGES[kind],
    rewrite: null,
  };
}
