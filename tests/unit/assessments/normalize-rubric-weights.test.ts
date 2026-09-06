import { describe, expect, test } from "vitest";
import { normalizeRubricWeights } from "@/lib/helpers/assessments/normalize-rubric-weights";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("normalizeRubricWeights", () => {
  test("splits equal weights evenly", () => {
    const shares = normalizeRubricWeights([
      { weight: 1 },
      { weight: 1 },
      { weight: 1 },
      { weight: 1 },
      { weight: 1 },
    ]).map((criterion) => criterion.weightShare);

    expect(shares).toEqual([0.2, 0.2, 0.2, 0.2, 0.2]);
  });

  test("divides unequal weights by their total", () => {
    expect(normalizeRubricWeights([{ weight: 3 }, { weight: 1 }])).toEqual([
      { weight: 3, weightShare: 0.75 },
      { weight: 1, weightShare: 0.25 },
    ]);
  });

  test("gives a single criterion the whole rubric", () => {
    expect(normalizeRubricWeights([{ weight: 7 }])).toEqual([
      { weight: 7, weightShare: 1 },
    ]);
  });

  test("returns nothing for an empty rubric", () => {
    expect(normalizeRubricWeights([])).toEqual([]);
  });

  test("shares nothing rather than NaN when every weight is zero", () => {
    expect(normalizeRubricWeights([{ weight: 0 }, { weight: 0 }])).toEqual([
      { weight: 0, weightShare: 0 },
      { weight: 0, weightShare: 0 },
    ]);
  });

  test("keeps the other fields of each criterion", () => {
    expect(
      normalizeRubricWeights([{ id: "a", title: "Tests", weight: 2 }]),
    ).toEqual([{ id: "a", title: "Tests", weight: 2, weightShare: 1 }]);
  });

  test("leaves the input untouched", () => {
    const criteria = [{ weight: 1 }];
    normalizeRubricWeights(criteria);
    expect(criteria).toEqual([{ weight: 1 }]);
  });
});
