import { ValidationError } from "@/lib/errors/common";
import type { ComputeCodeEvalLevelInput } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Weights are whole percents, so the sum is exact and rounding half up happens
// once; the result always lies between the lowest and highest dimension level.
/** A Code run's overall level: the profile-weighted mean of its dimension levels, rounded half up. */
export function computeCodeEvalLevel({
  dimensions,
  profile,
}: ComputeCodeEvalLevelInput): number {
  const levelsByKey = new Map(
    dimensions.map((dimension) => [dimension.key, dimension.level]),
  );
  const weightedSum = profile.dimensions.reduce((sum, weighted) => {
    const level = levelsByKey.get(weighted.key);
    if (level === undefined) {
      throw new ValidationError(`No graded level for ${weighted.key}.`);
    }
    return sum + level * weighted.weightPercent;
  }, 0);
  return Math.floor((weightedSum + 50) / 100);
}
