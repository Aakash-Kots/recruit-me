import { RELEVANCE_GRADE_GAINS } from "@/lib/constants/eval";
import { RelevanceGrade } from "@/lib/enums/eval";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Discounted cumulative gain over a list of grades, best position first. */
function computeDiscountedGain(grades: RelevanceGrade[]): number {
  return grades.reduce(
    // log2(index + 2) rather than log2(index + 1), or the first position divides
    // by zero. This is the standard formulation, with rank counted from one.
    (total, grade, index) =>
      total + RELEVANCE_GRADE_GAINS[grade] / Math.log2(index + 2),
    0,
  );
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Score a ranking against graded judgements, in 0..1. Graded rather than binary
 * because the interesting question is not who is relevant but who is on top.
 */
export function computeNdcg(
  rankedIds: string[],
  gradesById: ReadonlyMap<string, RelevanceGrade>,
  depth: number,
): number {
  const rankedGrades = rankedIds
    .slice(0, depth)
    .map((id) => gradesById.get(id) ?? RelevanceGrade.Irrelevant);

  // The best attainable ordering of everything judged relevant, not of what was
  // returned — a ranking that missed an ideal candidate must be penalised for it
  // rather than scored against the weaker set it managed to find.
  const idealGrades = [...gradesById.values()]
    .sort(
      (left, right) =>
        RELEVANCE_GRADE_GAINS[right] - RELEVANCE_GRADE_GAINS[left],
    )
    .slice(0, depth);

  const idealGain = computeDiscountedGain(idealGrades);

  // Nothing is relevant, so the ranking cannot be wrong about ordering — only
  // about returning anyone at all. This is the empty-by-design case, and it is
  // measurable precisely because a non-empty list scores zero here.
  if (idealGain === 0) return rankedIds.length === 0 ? 1 : 0;

  return computeDiscountedGain(rankedGrades) / idealGain;
}
