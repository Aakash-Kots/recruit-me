// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PARTIAL_DATE_PATTERN = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Turn a "YYYY", "YYYY-MM", or "YYYY-MM-DD" string into a UTC date. Anything
 * else returns null rather than a guess, so an unreadable date stays unknown
 * instead of becoming a range that evidence gets verified against.
 */
export function toResumeDate(value: string | null): Date | null {
  if (value === null) return null;

  const matched = PARTIAL_DATE_PATTERN.exec(value.trim());
  if (!matched) return null;

  const [, year, month, day] = matched;
  const monthIndex = month === undefined ? 0 : Number(month) - 1;
  const dayOfMonth = day === undefined ? 1 : Number(day);
  if (monthIndex < 0 || monthIndex > 11 || dayOfMonth < 1 || dayOfMonth > 31) {
    return null;
  }

  const parsed = new Date(Date.UTC(Number(year), monthIndex, dayOfMonth));

  // Date.UTC rolls February 31st forward to March and maps a two-digit year into
  // the 1900s, so the parts are read back rather than trusted.
  if (
    parsed.getUTCFullYear() !== Number(year) ||
    parsed.getUTCMonth() !== monthIndex ||
    parsed.getUTCDate() !== dayOfMonth
  ) {
    return null;
  }

  return parsed;
}
