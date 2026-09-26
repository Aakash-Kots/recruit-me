import { ASSESSMENT_MIN_START_WINDOW_MS } from "@/lib/constants/assessments";
import { roundUpToZonedHour } from "@/lib/helpers/assessments/round-up-to-zoned-hour";
import type { ResolveStartByInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MILLISECONDS_PER_HOUR = 3_600_000;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// With no invitation row (unreachable for a timed assessment, since issuing
// always inserts one) the floor alone decides.
/** The instant a freshly accepted timed assessment must be started by, rounded up to the hour in the sender's zone. */
export function resolveStartBy({
  acceptedAt,
  startWindowHours,
  invitationExpiresAt,
  timeZone,
}: ResolveStartByInput): Date {
  const floorMs = acceptedAt.getTime() + ASSESSMENT_MIN_START_WINDOW_MS;
  const baseMs =
    startWindowHours !== null
      ? acceptedAt.getTime() + startWindowHours * MILLISECONDS_PER_HOUR
      : (invitationExpiresAt?.getTime() ?? floorMs);

  return roundUpToZonedHour({
    instant: new Date(Math.max(baseMs, floorMs)),
    timeZone,
  });
}
