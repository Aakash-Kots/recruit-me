import { TZDate } from "@date-fns/tz";
import { addDays } from "date-fns";
import { roundUpToZonedHour } from "@/lib/helpers/assessments/round-up-to-zoned-hour";
import type { ResolveAcceptedDueAtInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Calendar days in the zone, not 24-hour blocks, so a 7-day window keeps its
// wall-clock hour across a DST shift instead of drifting by an hour.
/** The due date for a freshly accepted assessment: the pinned date, or the brief's window from acceptance. */
export function resolveAcceptedDueAt({
  pinnedDueAt,
  acceptedAt,
  deadlineDays,
  timeZone,
}: ResolveAcceptedDueAtInput): Date {
  return (
    pinnedDueAt ??
    roundUpToZonedHour({
      instant: addDays(new TZDate(acceptedAt, timeZone), deadlineDays),
      timeZone,
    })
  );
}
