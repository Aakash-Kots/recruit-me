// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MS_PER_HOUR = 3_600_000;

const HOURS_BEFORE_DAYS = 48;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** A turnaround at one decimal: hours below two days ("18.5 hours"), days above ("2.4 days"). */
export function formatCohortTurnaround(ms: number): string {
  const hours = ms / MS_PER_HOUR;
  return hours < HOURS_BEFORE_DAYS
    ? `${hours.toFixed(1)} hours`
    : `${(hours / 24).toFixed(1)} days`;
}
