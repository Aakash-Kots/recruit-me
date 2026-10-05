import { codeCriterionAnswerSchema } from "@/lib/schemas";
import type {
  CodeCriterionAnswerRead,
  ReadCodeCriterionAnswersInput,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Read apart from the rest of the answer and item by item, so one malformed or
// stray criterion is dropped instead of failing the whole review.
/** The answers for the pinned ids in pinned order, first answer wins, with what was dropped and what is missing. */
export function readCodeCriterionAnswers({
  answer,
  criterionIds,
}: ReadCodeCriterionAnswersInput): CodeCriterionAnswerRead {
  const rawCriteria =
    typeof answer === "object" && answer !== null && "criteria" in answer
      ? answer.criteria
      : undefined;
  const entries: unknown[] = Array.isArray(rawCriteria) ? rawCriteria : [];

  const parsed = entries.map((entry, index) => ({
    index,
    result: codeCriterionAnswerSchema.safeParse(entry),
  }));
  const valid = parsed.flatMap(({ result }) =>
    result.success ? [result.data] : [],
  );
  const malformedIssues = parsed.flatMap(({ index, result }) =>
    result.success
      ? []
      : result.error.issues.map(
          (issue) =>
            `criteria.${[index, ...issue.path].join(".")}: ${issue.message}`,
        ),
  );
  const unknownIssues = valid
    .filter((entry) => !criterionIds.includes(entry.id))
    .map((entry) => `criteria: ${entry.id} is not a criterion id`);
  const duplicateIssues = criterionIds
    .filter((id) => valid.filter((entry) => entry.id === id).length > 1)
    .map((id) => `criteria: answer ${id} once`);

  const answers = criterionIds.flatMap((id) => {
    const first = valid.find((entry) => entry.id === id);
    return first === undefined ? [] : [first];
  });

  return {
    answers,
    issues: [...malformedIssues, ...unknownIssues, ...duplicateIssues],
    missingIds: criterionIds.filter(
      (id) => !answers.some((entry) => entry.id === id),
    ),
  };
}
