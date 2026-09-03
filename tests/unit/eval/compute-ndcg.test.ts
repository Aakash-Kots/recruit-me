import { describe, expect, test } from "vitest";
import { RELEVANCE_GRADE_GAINS } from "@/lib/constants/eval";
import { RelevanceGrade } from "@/lib/enums/eval";
import { computeNdcg } from "@/lib/helpers/eval/compute-ndcg";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildGrades(
  entries: [string, RelevanceGrade][],
): ReadonlyMap<string, RelevanceGrade> {
  return new Map(entries);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("computeNdcg", () => {
  test("the ideal ordering scores exactly 1", () => {
    const grades = buildGrades([
      ["ideal", RelevanceGrade.Ideal],
      ["relevant", RelevanceGrade.Relevant],
    ]);
    expect(computeNdcg(["ideal", "relevant"], grades, 10)).toBeCloseTo(1, 12);
  });

  test("reversing the ideal ordering scores below it", () => {
    const grades = buildGrades([
      ["ideal", RelevanceGrade.Ideal],
      ["relevant", RelevanceGrade.Relevant],
    ]);
    expect(computeNdcg(["relevant", "ideal"], grades, 10)).toBeLessThan(1);
  });

  test("unjudged ids in the ranking count as irrelevant", () => {
    const grades = buildGrades([["ideal", RelevanceGrade.Ideal]]);
    expect(computeNdcg(["stranger", "ideal"], grades, 10)).toBeLessThan(1);
    expect(computeNdcg(["stranger", "ideal"], grades, 10)).toBeGreaterThan(0);
  });

  // The ideal gain is taken over everything judged relevant, not over what was
  // returned — a ranking that missed an ideal candidate has to be penalised for
  // missing it rather than scored against the weaker set it managed to find.
  test("missing a relevant candidate entirely is penalised", () => {
    const grades = buildGrades([
      ["found", RelevanceGrade.Relevant],
      ["missed", RelevanceGrade.Ideal],
    ]);
    expect(computeNdcg(["found"], grades, 10)).toBeLessThan(1);
  });

  test("only the first `depth` positions are read", () => {
    const grades = buildGrades([["ideal", RelevanceGrade.Ideal]]);
    expect(computeNdcg(["filler", "ideal"], grades, 1)).toBe(0);
  });

  // The empty-by-design case, and the reason `labels: []` is a different value
  // from `labels: null`. Nothing is relevant, so returning nobody is perfect and
  // returning anybody is wrong — both fully measurable without a single grade.
  test("nothing relevant scores 1 for an empty result and 0 for a non-empty one", () => {
    const nothingRelevant = buildGrades([]);
    expect(computeNdcg([], nothingRelevant, 10)).toBe(1);
    expect(computeNdcg(["anyone"], nothingRelevant, 10)).toBe(0);
  });

  test("a set graded entirely irrelevant behaves the same as an empty one", () => {
    const allIrrelevant = buildGrades([["a", RelevanceGrade.Irrelevant]]);
    expect(computeNdcg(["a"], allIrrelevant, 10)).toBe(0);
    expect(computeNdcg([], allIrrelevant, 10)).toBe(1);
  });

  // 2^grade - 1, so an ideal match is worth materially more than a relevant one
  // rather than one step more. This is what makes the top of the list dominate.
  test("the grade gains are exponential rather than linear", () => {
    expect(RELEVANCE_GRADE_GAINS[RelevanceGrade.Irrelevant]).toBe(0);
    expect(RELEVANCE_GRADE_GAINS[RelevanceGrade.Relevant]).toBe(1);
    expect(RELEVANCE_GRADE_GAINS[RelevanceGrade.Ideal]).toBe(3);
  });

  test("the discount is logarithmic, so a lower position is worth strictly less", () => {
    const grades = buildGrades([
      ["a", RelevanceGrade.Relevant],
      ["b", RelevanceGrade.Relevant],
      ["c", RelevanceGrade.Relevant],
    ]);
    const twoAtTop = computeNdcg(["a", "b", "filler"], grades, 3);
    const twoAtBottom = computeNdcg(["filler", "a", "b"], grades, 3);
    expect(twoAtTop).toBeGreaterThan(twoAtBottom);
  });
});
