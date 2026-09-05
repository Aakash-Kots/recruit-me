import { LeadTimelineEntryKind } from "@/lib/enums/leads";
import type { LeadTimelineEntry, LeadTransitionRow } from "@/lib/types/leads";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The three kinds are read off the two stage ends rather than stored: a row with
// no from-stage is the lead arriving, a row whose ends differ is a move, and a
// row whose ends are equal is an outcome recorded without leaving the stage.
/** Turn a lead's transition rows into what its history actually says, newest first. */
export function buildLeadTimeline(
  rows: LeadTransitionRow[],
): LeadTimelineEntry[] {
  return rows
    .map((row): LeadTimelineEntry => {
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
    })
    .sort(
      (left, right) => right.occurredAt.getTime() - left.occurredAt.getTime(),
    );
}
