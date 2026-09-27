import { AssessmentSessionEventKind } from "@/lib/enums/workbench";
import { toSessionEventSource } from "@/lib/helpers/workbench/to-session-event-source";
import type { EventSourcePresence, EventSourceRow } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A wrong list here silently nulls whole metric groups: presence and diff review
// need a heartbeat-bearing source, and the hook and daemon fields need their source.
/** Which sources reported at all, and which reported a heartbeat, from loaded event rows. */
export function toEventSourcePresence(
  rows: readonly EventSourceRow[],
): EventSourcePresence {
  const present = new Set(rows.map((row) => row.source));
  const heartbeat = new Set(
    rows
      .filter((row) => row.kind === AssessmentSessionEventKind.WorkbenchHeartbeat)
      .map((row) => row.source),
  );
  const toKnownSources = (sources: Set<string>) =>
    [...sources].flatMap((value) => {
      const source = toSessionEventSource(value);
      return source === null ? [] : [source];
    });
  return {
    presentSources: toKnownSources(present),
    heartbeatSources: toKnownSources(heartbeat),
  };
}
