import type {
  AssessmentHumanReviewScore,
  RubricCriterionView,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ComputeWeightedRubricScoreInput = {
  criteria: readonly RubricCriterionView[];
  scores: readonly AssessmentHumanReviewScore[];
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Null unless every criterion was scored: the shares sum to less than one
// otherwise, so a partial mean reads systematically low and looks like a verdict
// rather than an unfinished sheet.
/** Weight one reviewer's scores by criterion share, or null if the sheet is partial. */
export function computeWeightedRubricScore({
  criteria,
  scores,
}: ComputeWeightedRubricScoreInput): number | null {
  if (criteria.length === 0) return null;

  const scoreByCriterionId = new Map(
    scores.map((score) => [score.criterionId, score.score]),
  );

  let weighted = 0;
  for (const criterion of criteria) {
    const score = scoreByCriterionId.get(criterion.id);
    if (score === undefined) return null;
    weighted += score * criterion.weightShare;
  }

  return weighted;
}
