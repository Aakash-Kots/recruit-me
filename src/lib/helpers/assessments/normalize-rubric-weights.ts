// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Shares are derived rather than stored, so a company can add a criterion
// without rewriting every weight it already chose.
/** Stamp each criterion with its weight as a fraction of the rubric's total. */
export function normalizeRubricWeights<T extends { weight: number }>(
  criteria: T[],
): (T & { weightShare: number })[] {
  const total = criteria.reduce((sum, criterion) => sum + criterion.weight, 0);

  // An empty rubric and an all-zero rubric both divide by zero, and a NaN share
  // would render as "NaN%" rather than as the mistake it is.
  return criteria.map((criterion) => ({
    ...criterion,
    weightShare: total > 0 ? criterion.weight / total : 0,
  }));
}
