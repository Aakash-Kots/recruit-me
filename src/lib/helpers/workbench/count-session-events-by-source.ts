import { SessionEventSource } from "@/lib/enums/workbench";
import type { SessionEventKindCount } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NO_SOURCE_COUNTS: Record<SessionEventSource, number> = {
  [SessionEventSource.Browser]: 0,
  [SessionEventSource.Daemon]: 0,
  [SessionEventSource.Server]: 0,
  [SessionEventSource.Harness]: 0,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** How many session events each source accounts for, summed over its kinds; 0 for a source with none. */
export function countSessionEventsBySource(
  counts: readonly SessionEventKindCount[],
): Record<SessionEventSource, number> {
  return counts.reduce(
    (totals, entry) => ({
      ...totals,
      [entry.source]: totals[entry.source] + entry.count,
    }),
    NO_SOURCE_COUNTS,
  );
}
