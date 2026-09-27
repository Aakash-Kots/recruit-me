// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListSleepHopsInput = {
  fromAt: Date;
  untilAt: Date;
  /** The longest one sleep may last. */
  maxSleepMs: number;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Each hop is an absolute instant, so a replay that recomputes the list from the
// same memoised `fromAt` gets the same instants, and the same step ids.
/** The instants to sleep until, in order, so no single sleep exceeds the cap and the last is the target. */
export function listSleepHops({
  fromAt,
  untilAt,
  maxSleepMs,
}: ListSleepHopsInput): Date[] {
  const intermediateCount = Math.max(
    0,
    Math.ceil((untilAt.getTime() - fromAt.getTime()) / maxSleepMs) - 1,
  );
  const intermediates = Array.from(
    { length: intermediateCount },
    (_, index) => new Date(fromAt.getTime() + (index + 1) * maxSleepMs),
  );
  return [...intermediates, untilAt];
}
