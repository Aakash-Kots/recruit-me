// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A fixed locale so the server render and the client hydration agree.
const CALENDAR_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** A date as "Sep 4, 2026", for expiries and join dates. */
export function formatCalendarDate(date: Date): string {
  return CALENDAR_DATE_FORMATTER.format(date);
}
