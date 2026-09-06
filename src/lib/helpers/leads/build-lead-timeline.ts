import { CallStatus } from "@/lib/enums/calls";
import { LeadTimelineEntryKind } from "@/lib/enums/leads";
import type { CallView } from "@/lib/types/calls";
import type {
  LeadCallEntry,
  LeadTimelineEntry,
  LeadTransitionEntry,
  LeadTransitionRow,
} from "@/lib/types/leads";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildLeadTimelineInput = {
  transitions: LeadTransitionRow[];
  calls: CallView[];
  /** Passed in rather than read, so a page renders the same twice. */
  now: Date;
};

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

/** A call as the timeline carries it, dated by when it is meant to happen. */
function toCallEntry(call: CallView, now: Date): LeadCallEntry {
  return {
    id: call.callId,
    occurredAt: call.scheduledAt,
    actorName: call.scheduledByName,
    kind: LeadTimelineEntryKind.Call,
    call,
    isUpcoming:
      call.status === CallStatus.Scheduled &&
      call.scheduledAt.getTime() > now.getTime(),
  };
}

// A scheduled call sorts above everything that has already happened, because
// the next conversation is the most useful row on the page.
/** Turn a lead's moves and calls into one list, newest first. */
export function buildLeadTimeline({
  transitions,
  calls,
  now,
}: BuildLeadTimelineInput): LeadTimelineEntry[] {
  return [
    ...transitions.map(toTransitionEntry),
    ...calls.map((call) => toCallEntry(call, now)),
  ].sort((left, right) => right.occurredAt.getTime() - left.occurredAt.getTime());
}
