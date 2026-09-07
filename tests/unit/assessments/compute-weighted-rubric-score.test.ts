import { describe, expect, test } from "vitest";
import { computeWeightedRubricScore } from "@/lib/helpers/assessments/compute-weighted-rubric-score";
import type { RubricCriterionView } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

function criterion(
  id: string,
  weight: number,
  weightShare: number,
): RubricCriterionView {
  return {
    id,
    title: id,
    description: "",
    weight,
    position: 0,
    weightShare,
  };
}

const EQUAL_RUBRIC: readonly RubricCriterionView[] = [
  criterion("correctness", 1, 0.5),
  criterion("tests", 1, 0.5),
];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("computeWeightedRubricScore", () => {
  test("averages equally weighted criteria", () => {
    expect(
      computeWeightedRubricScore({
        criteria: EQUAL_RUBRIC,
        scores: [
          { criterionId: "correctness", score: 4, comment: null },
          { criterionId: "tests", score: 2, comment: null },
        ],
      }),
    ).toBe(3);
  });

  test("weights each criterion by its share", () => {
    expect(
      computeWeightedRubricScore({
        criteria: [criterion("correctness", 3, 0.75), criterion("tests", 1, 0.25)],
        scores: [
          { criterionId: "correctness", score: 4, comment: null },
          { criterionId: "tests", score: 2, comment: null },
        ],
      }),
    ).toBe(3.5);
  });

  test("refuses to score a sheet with a criterion left unscored", () => {
    expect(
      computeWeightedRubricScore({
        criteria: EQUAL_RUBRIC,
        scores: [{ criterionId: "correctness", score: 4, comment: null }],
      }),
    ).toBeNull();
  });

  test("refuses to score an empty rubric", () => {
    expect(computeWeightedRubricScore({ criteria: [], scores: [] })).toBeNull();
  });

  test("ignores a score against a criterion the rubric does not have", () => {
    expect(
      computeWeightedRubricScore({
        criteria: [criterion("correctness", 1, 1)],
        scores: [
          { criterionId: "correctness", score: 5, comment: null },
          { criterionId: "retired", score: 1, comment: null },
        ],
      }),
    ).toBe(5);
  });
});
