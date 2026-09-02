// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Always UTC: a month boundary that moved with the reader's timezone would make
// the same history report different activity to different people.
/** Bucket a timestamp into the `2023-04` key monthly activity is grouped by. */
export function toUtcMonthKey(timestampMs: number): string {
  return new Date(timestampMs).toISOString().slice(0, 7);
}
