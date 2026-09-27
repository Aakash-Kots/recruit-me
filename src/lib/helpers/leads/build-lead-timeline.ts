import { LeadTimelineEntryKind } from "@/lib/enums/leads";
import type { LeadTransitionEntry, LeadTransitionRow } from "@/lib/types/leads";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The three transition kinds are read off the two stage ends rather than
// stored: a row with no from-stage is the lead arriving, a row whose ends
// differ is a move, and a row whose ends are equal is an outcome in place.
/** What one transition row actually says happened. */
function toTransitionEntry(row: LeadTransitionRow): LeadTransitionEntry {
  const base = {
    id: row.id,
    occurredAt: row.movedAt,
    actorName: row.movedByName,
  };

  if (row.fromStageName === null) {
    return {
      ...base,
      kind: LeadTimelineEntryKind.Created,
      stageName: row.toStageName,
    };
  }

  if (row.fromStageName === row.toStageName) {
    return {
      ...base,
      kind: LeadTimelineEntryKind.StatusChanged,
      stageName: row.toStageName,
      status: row.leadStatus,
    };
  }

  return {
    ...base,
    kind: LeadTimelineEntryKind.StageChanged,
    fromStageName: row.fromStageName,
    toStageName: row.toStageName,
  };
}

/** Turn a lead's moves and outcomes into one list, newest first. */
export function buildLeadTimeline(
  transitions: LeadTransitionRow[],
): LeadTransitionEntry[] {
  return transitions
    .map(toTransitionEntry)
    .sort(
      (left, right) => right.occurredAt.getTime() - left.occurredAt.getTime(),
    );
}
