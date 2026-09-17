import { tzOffset } from "@date-fns/tz";
import type { RoundUpToZonedHourInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MILLISECONDS_PER_HOUR = 3_600_000;

const MILLISECONDS_PER_MINUTE = 60_000;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Uses the zone's offset at the instant itself: flooring a wall-clock hour
// instead picks one reading of an ambiguous fall-back hour, which can land after it.
/** Round an instant up to the next whole hour in the zone; an on-hour instant is unchanged. */
export function roundUpToZonedHour({
  instant,
  timeZone,
}: RoundUpToZonedHourInput): Date {
  const offsetMs = tzOffset(timeZone, instant) * MILLISECONDS_PER_MINUTE;
  const intoHourMs = (instant.getTime() + offsetMs) % MILLISECONDS_PER_HOUR;
  if (intoHourMs === 0) {
    return new Date(instant.getTime());
  }
  return new Date(instant.getTime() + MILLISECONDS_PER_HOUR - intoHourMs);
}
