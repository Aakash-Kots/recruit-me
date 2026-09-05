// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ComputeDaysInStageInput = {
  enteredAt: Date;
  /** Passed in rather than read, so the number is the same on both renders. */
  now: Date;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MILLISECONDS_PER_DAY = 86_400_000;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Floored rather than rounded: a lead that arrived this morning has been in the
// stage for zero days, and "1 day" would be a claim about a day not yet spent.
/** Whole days a lead has stood in its current stage, never negative. */
export function computeDaysInStage({
  enteredAt,
  now,
}: ComputeDaysInStageInput): number {
  const elapsed = now.getTime() - enteredAt.getTime();
  return elapsed <= 0 ? 0 : Math.floor(elapsed / MILLISECONDS_PER_DAY);
}
