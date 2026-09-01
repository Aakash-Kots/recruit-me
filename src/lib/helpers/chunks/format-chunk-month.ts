// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MONTH_NAMES = [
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
] as const;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A fixed month table rather than toLocaleDateString: chunk text is compared
// against its stored copy to decide whether to re-embed, so a locale- or
// timezone-dependent rendering would re-embed the whole corpus on a host change.
/** Render a date as "Mar 2024", deterministically across machines. */
export function formatChunkMonth(date: Date): string {
  return `${MONTH_NAMES[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}
