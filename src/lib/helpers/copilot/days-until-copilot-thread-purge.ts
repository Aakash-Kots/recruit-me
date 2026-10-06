import { differenceInDays } from "date-fns";
import { COPILOT_DELETED_THREAD_RETENTION_DAYS } from "@/lib/constants/copilot";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DaysUntilCopilotThreadPurgeInput = {
  deletedAt: Date;
  now: Date;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Whole days elapsed are floored, so a thread deleted moments ago reads the full
// retention, and one past it reads 0 until the nightly purge removes it.
/** Whole days a deleted copilot thread has left before the purge job removes it. */
export function daysUntilCopilotThreadPurge({
  deletedAt,
  now,
}: DaysUntilCopilotThreadPurgeInput): number {
  return Math.max(
    0,
    COPILOT_DELETED_THREAD_RETENTION_DAYS - differenceInDays(now, deletedAt),
  );
}
