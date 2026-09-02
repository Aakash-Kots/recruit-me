// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MONTH_ABBREVIATIONS: readonly string[] = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// UTC and a hand-rolled table rather than toLocaleString: the server and the
// browser resolve a locale differently, and the mismatch surfaces as a
// hydration error on a string nobody reads closely enough to notice is wrong.
/** Render an ISO timestamp as `Aug 2025`, or null if it is not a date. */
export function formatMonthYear(isoTimestamp: string): string | null {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return null;

  const month = MONTH_ABBREVIATIONS[date.getUTCMonth()];
  return month === undefined ? null : `${month} ${date.getUTCFullYear()}`;
}
