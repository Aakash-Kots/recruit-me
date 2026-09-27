import { resolveNextRefreshAt } from "@/lib/helpers/assessments/resolve-next-refresh-at";
import type { ResolveEarliestRefreshAtInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// One refresh re-reads the whole list, so a list needs only its soonest instant.
/** The soonest instant any assessment on a list is due to change, or null if none is. */
export function resolveEarliestRefreshAt({
  assessments,
  now,
}: ResolveEarliestRefreshAtInput): Date | null {
  return assessments.reduce<Date | null>((earliest, assessment) => {
    const instant = resolveNextRefreshAt({ assessment, now });
    if (instant === null) return earliest;
    return earliest === null || instant < earliest ? instant : earliest;
  }, null);
}
