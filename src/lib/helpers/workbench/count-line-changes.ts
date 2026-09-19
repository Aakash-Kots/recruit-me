// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The line delta one save applied, as a single-hunk approximation. */
export type LineChangeCounts = {
  added: number;
  removed: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A single-hunk approximation, not a full diff: it trims the common head and
// tail so telemetry sees a plausible +/- without an O(n·m) edit-distance pass.
/** Count the lines one edit added and removed, trimming the shared head and tail. */
export function countLineChanges(
  previous: string,
  next: string,
): LineChangeCounts {
  if (previous === next) return { added: 0, removed: 0 };

  const previousLines = previous.split("\n");
  const nextLines = next.split("\n");
  const shorter = Math.min(previousLines.length, nextLines.length);

  let start = 0;
  while (start < shorter && previousLines[start] === nextLines[start]) {
    start += 1;
  }

  let previousEnd = previousLines.length;
  let nextEnd = nextLines.length;
  while (
    previousEnd > start &&
    nextEnd > start &&
    previousLines[previousEnd - 1] === nextLines[nextEnd - 1]
  ) {
    previousEnd -= 1;
    nextEnd -= 1;
  }

  return { added: nextEnd - start, removed: previousEnd - start };
}
