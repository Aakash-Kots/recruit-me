import type {
  AssessmentHumanReviewBoard,
  RubricCriterionMean,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Partial sheets count here, unlike the weighted mean: a criterion one reviewer
// has scored is still a read on that criterion.
/** Each rubric criterion's mean score across every reviewer, in rubric order. */
export function computeCriterionMeans(
  board: Pick<AssessmentHumanReviewBoard, "criteria" | "reviewers">,
): RubricCriterionMean[] {
  return board.criteria.map((criterion) => {
    const scores = board.reviewers.flatMap((reviewer) =>
      reviewer.scores
        .filter((score) => score.criterionId === criterion.id)
        .map((score) => score.score),
    );
    return {
      criterionId: criterion.id,
      title: criterion.title,
      mean:
        scores.length === 0
          ? null
          : scores.reduce((sum, score) => sum + score, 0) / scores.length,
      scoredCount: scores.length,
    };
  });
}
