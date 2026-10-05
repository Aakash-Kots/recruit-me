import { SUCCESS_CRITERION_LINT_MESSAGES } from "@/lib/constants/success-criteria";
import { lintSuccessCriterion } from "@/lib/helpers/assessments/lint-success-criterion";
import { toComparableText } from "@/lib/helpers/common/to-comparable-text";
import {
  type RoleAssessmentSuccessCriterion,
  roleAssessmentSuccessCriterionSchema,
} from "@/lib/schemas";
import type {
  ResolveSuccessCriteriaSuggestionsInput,
  SuccessCriteriaSuggestions,
  SuccessCriterionLintFlag,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Reduce a criterion to the form duplicates are compared in. */
function toDuplicateKey(text: string): string {
  return toComparableText(text).replace(/\.+$/, "");
}

/** Whether text is a criterion we would save and not then flag ourselves. */
function isAcceptableCriterionText(text: string): boolean {
  const parsed =
    roleAssessmentSuccessCriterionSchema.shape.text.safeParse(text);
  return parsed.success && lintSuccessCriterion(parsed.data) === null;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Hold the model's answer to the rules the author's own criteria follow: drop
 * suggestions we would reject or flag, or that repeat a criterion, and read each
 * flag's 1-based number back as a place in the list that was sent.
 */
export function resolveSuccessCriteriaSuggestions({
  output,
  criteria,
  count,
}: ResolveSuccessCriteriaSuggestionsInput): SuccessCriteriaSuggestions {
  const existingKeys = new Set(
    criteria.map((criterion) => toDuplicateKey(criterion.text)),
  );

  const suggestions = output.suggestions
    .flatMap((suggestion): RoleAssessmentSuccessCriterion[] => {
      const parsed = roleAssessmentSuccessCriterionSchema.safeParse(suggestion);
      if (!parsed.success || lintSuccessCriterion(parsed.data.text) !== null)
        return [];
      return [parsed.data];
    })
    .filter(
      (suggestion, position, all) =>
        !existingKeys.has(toDuplicateKey(suggestion.text)) &&
        all.findIndex(
          (earlier) =>
            toDuplicateKey(earlier.text) === toDuplicateKey(suggestion.text),
        ) === position,
    )
    .slice(0, count);

  const flags = output.flags
    .flatMap((flag): SuccessCriterionLintFlag[] => {
      const index = flag.criterion - 1;
      if (index < 0 || index >= criteria.length) return [];
      const message = flag.message.trim();
      const rewrite = flag.rewrite?.trim() ?? null;
      return [
        {
          index,
          kind: flag.kind,
          message:
            message === ""
              ? SUCCESS_CRITERION_LINT_MESSAGES[flag.kind]
              : message,
          rewrite:
            rewrite !== null && isAcceptableCriterionText(rewrite)
              ? rewrite
              : null,
        },
      ];
    })
    .filter(
      (flag, position, all) =>
        all.findIndex((earlier) => earlier.index === flag.index) === position,
    );

  return { suggestions, flags };
}
