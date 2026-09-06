import { describe, expect, test } from "vitest";
import { CallBookingSource, CallKind, CallStatus } from "@/lib/enums/calls";
import { LeadStatus, LeadTimelineEntryKind } from "@/lib/enums/leads";
import { buildLeadTimeline } from "@/lib/helpers/leads/build-lead-timeline";
import type { CallView } from "@/lib/types/calls";
import type { LeadTransitionRow } from "@/lib/types/leads";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CREATION_ROW: LeadTransitionRow = {
  id: "t1",
  fromStageName: null,
  toStageName: "Sourced",
  leadStatus: LeadStatus.Active,
  movedByName: "Rae",
  movedAt: new Date("2026-09-01T10:00:00Z"),
};

const MOVE_ROW: LeadTransitionRow = {
  id: "t2",
  fromStageName: "Sourced",
  toStageName: "Intro call",
  leadStatus: LeadStatus.Active,
  movedByName: "Rae",
  movedAt: new Date("2026-09-02T10:00:00Z"),
};

const OUTCOME_ROW: LeadTransitionRow = {
  id: "t3",
  fromStageName: "Intro call",
  toStageName: "Intro call",
  leadStatus: LeadStatus.Hired,
  movedByName: null,
  movedAt: new Date("2026-09-03T10:00:00Z"),
};

const NOW = new Date("2026-09-04T10:00:00Z");

const SCHEDULED_CALL: CallView = {
  callId: "c1",
  leadId: "l1",
  kind: CallKind.Intro,
  status: CallStatus.Scheduled,
  scheduledAt: new Date("2026-09-06T10:00:00Z"),
  durationMinutes: 30,
  meetingUrl: "https://example.com/room",
  summary: null,
  bookingSource: CallBookingSource.Manual,
  participants: [],
  scheduledByName: "Rae",
};

const PAST_CALL: CallView = {
  ...SCHEDULED_CALL,
  callId: "c2",
  status: CallStatus.Completed,
  scheduledAt: new Date("2026-09-02T18:00:00Z"),
  summary: "Went well",
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildLeadTimeline", () => {
  test("reads a row with no from-stage as the lead arriving", () => {
    expect(buildLeadTimeline({ transitions: [CREATION_ROW], calls: [], now: NOW })).toEqual([
      {
        id: "t1",
        kind: LeadTimelineEntryKind.Created,
        stageName: "Sourced",
        actorName: "Rae",
        occurredAt: CREATION_ROW.movedAt,
      },
    ]);
  });

  test("reads differing ends as a move", () => {
    expect(buildLeadTimeline({ transitions: [MOVE_ROW], calls: [], now: NOW })).toEqual([
      {
        id: "t2",
        kind: LeadTimelineEntryKind.StageChanged,
        fromStageName: "Sourced",
        toStageName: "Intro call",
        actorName: "Rae",
        occurredAt: MOVE_ROW.movedAt,
      },
    ]);
  });

  test("reads equal ends as an outcome recorded in place", () => {
    expect(buildLeadTimeline({ transitions: [OUTCOME_ROW], calls: [], now: NOW })).toEqual([
      {
        id: "t3",
        kind: LeadTimelineEntryKind.StatusChanged,
        stageName: "Intro call",
        status: LeadStatus.Hired,
        actorName: null,
        occurredAt: OUTCOME_ROW.movedAt,
      },
    ]);
  });

  test("orders the newest entry first", () => {
    const entries = buildLeadTimeline({
      transitions: [CREATION_ROW, OUTCOME_ROW, MOVE_ROW],
      calls: [],
      now: NOW,
    });
    expect(entries.map((entry) => entry.id)).toEqual(["t3", "t2", "t1"]);
  });

  test("passes a removed stage through as null rather than dropping the move", () => {
    const [entry] = buildLeadTimeline({
      transitions: [{ ...MOVE_ROW, toStageName: null }],
      calls: [],
      now: NOW,
    });
    expect(entry).toEqual({
      id: "t2",
      kind: LeadTimelineEntryKind.StageChanged,
      fromStageName: "Sourced",
      toStageName: null,
      actorName: "Rae",
      occurredAt: MOVE_ROW.movedAt,
    });
  });

  test("interleaves calls with moves by when they are meant to happen", () => {
    const entries = buildLeadTimeline({
      transitions: [CREATION_ROW, MOVE_ROW, OUTCOME_ROW],
      calls: [SCHEDULED_CALL, PAST_CALL],
      now: NOW,
    });
    expect(entries.map((entry) => entry.id)).toEqual([
      "c1",
      "t3",
      "c2",
      "t2",
      "t1",
    ]);
  });

  test("marks a scheduled call still ahead as upcoming, and a past one not", () => {
    const entries = buildLeadTimeline({
      transitions: [],
      calls: [SCHEDULED_CALL, PAST_CALL],
      now: NOW,
    });
    expect(
      entries.map((entry) =>
        entry.kind === LeadTimelineEntryKind.Call ? entry.isUpcoming : null,
      ),
    ).toEqual([true, false]);
  });

  test("does not treat a cancelled call in the future as upcoming", () => {
    const [entry] = buildLeadTimeline({
      transitions: [],
      calls: [{ ...SCHEDULED_CALL, status: CallStatus.Cancelled }],
      now: NOW,
    });
    expect(
      entry?.kind === LeadTimelineEntryKind.Call ? entry.isUpcoming : null,
    ).toBe(false);
  });
});
