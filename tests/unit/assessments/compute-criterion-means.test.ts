import { describe, expect, test } from "vitest";
import { computeCriterionMeans } from "@/lib/helpers/assessments/compute-criterion-means";
import type {
  AssessmentHumanReviewSummary,
  RubricCriterionView,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CRITERIA: RubricCriterionView[] = [
  { id: "c1", title: "Correctness", description: "", weight: 2, position: 0, weightShare: 0.5 },
  { id: "c2", title: "Design", description: "", weight: 1, position: 1, weightShare: 0.25 },
  { id: "c3", title: "Testing", description: "", weight: 1, position: 2, weightShare: 0.25 },
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildReviewer(
  id: string,
  scores: Record<string, number>,
): AssessmentHumanReviewSummary {
  const entries = Object.entries(scores);
  return {
    reviewerUserId: id,
    reviewerName: `Reviewer ${id}`,
    scores: entries.map(([criterionId, score]) => ({ criterionId, score, comment: null })),
    weightedScore: null,
    isComplete: entries.length === CRITERIA.length,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("computeCriterionMeans", () => {
  test("no reviewers leaves every criterion unscored, in rubric order", () => {
    expect(computeCriterionMeans({ criteria: CRITERIA, reviewers: [] })).toEqual([
      { criterionId: "c1", title: "Correctness", mean: null, scoredCount: 0 },
      { criterionId: "c2", title: "Design", mean: null, scoredCount: 0 },
      { criterionId: "c3", title: "Testing", mean: null, scoredCount: 0 },
    ]);
  });

  test("averages every sheet's score per criterion, partial sheets included", () => {
    const means = computeCriterionMeans({
      criteria: CRITERIA,
      reviewers: [
        buildReviewer("a", { c1: 4, c2: 3, c3: 5 }),
        buildReviewer("b", { c1: 3 }),
      ],
    });
    expect(means.map((criterion) => [criterion.mean, criterion.scoredCount])).toEqual([
      [3.5, 2],
      [3, 1],
      [5, 1],
    ]);
  });
});
