import { describe, expect, test } from "vitest";
import { LeadStatus, LeadTimelineEntryKind } from "@/lib/enums/leads";
import { buildLeadTimeline } from "@/lib/helpers/leads/build-lead-timeline";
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

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildLeadTimeline", () => {
  test("reads a row with no from-stage as the lead arriving", () => {
    expect(buildLeadTimeline([CREATION_ROW])).toEqual([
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
    expect(buildLeadTimeline([MOVE_ROW])).toEqual([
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
    expect(buildLeadTimeline([OUTCOME_ROW])).toEqual([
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
    const entries = buildLeadTimeline([CREATION_ROW, OUTCOME_ROW, MOVE_ROW]);
    expect(entries.map((entry) => entry.id)).toEqual(["t3", "t2", "t1"]);
  });

  test("passes a removed stage through as null rather than dropping the move", () => {
    const [entry] = buildLeadTimeline([
      { ...MOVE_ROW, toStageName: null },
    ]);
    expect(entry).toEqual({
      id: "t2",
      kind: LeadTimelineEntryKind.StageChanged,
      fromStageName: "Sourced",
      toStageName: null,
      actorName: "Rae",
      occurredAt: MOVE_ROW.movedAt,
    });
  });
});
