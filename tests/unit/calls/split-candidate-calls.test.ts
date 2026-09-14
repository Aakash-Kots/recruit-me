import { describe, expect, test } from "vitest";
import { CallKind } from "@/lib/enums/calls";
import { splitCandidateCalls } from "@/lib/helpers/calls/split-candidate-calls";
import type { CandidateCallView } from "@/lib/types/calls";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NOW = new Date("2026-09-04T10:00:00Z");

/** One call, dated; nothing else about it changes what the split does. */
function buildCall(callId: string, isoScheduledAt: string): CandidateCallView {
  return {
    callId,
    organizationName: "Acme",
    kind: CallKind.Intro,
    scheduledAt: new Date(isoScheduledAt),
    durationMinutes: 30,
    meetingUrl: "https://example.com/room",
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("splitCandidateCalls", () => {
  test("puts a call starting right now in the upcoming group", () => {
    const groups = splitCandidateCalls({
      calls: [buildCall("c1", "2026-09-04T10:00:00Z")],
      now: NOW,
    });
    expect(groups.upcoming.map((call) => call.callId)).toEqual(["c1"]);
    expect(groups.past).toEqual([]);
  });

  test("keeps a call that has started but not ended in the upcoming group", () => {
    const groups = splitCandidateCalls({
      calls: [buildCall("under-way", "2026-09-04T09:45:00Z")],
      now: NOW,
    });
    expect(groups.upcoming.map((call) => call.callId)).toEqual(["under-way"]);
    expect(groups.past).toEqual([]);
  });

  test("moves a call to the past group once its duration has elapsed", () => {
    const groups = splitCandidateCalls({
      calls: [buildCall("just-ended", "2026-09-04T09:30:00Z")],
      now: NOW,
    });
    expect(groups.upcoming).toEqual([]);
    expect(groups.past.map((call) => call.callId)).toEqual(["just-ended"]);
  });

  test("separates either side of now", () => {
    const groups = splitCandidateCalls({
      calls: [
        buildCall("later", "2026-09-05T10:00:00Z"),
        buildCall("earlier", "2026-09-03T10:00:00Z"),
      ],
      now: NOW,
    });
    expect(groups.upcoming.map((call) => call.callId)).toEqual(["later"]);
    expect(groups.past.map((call) => call.callId)).toEqual(["earlier"]);
  });

  test("orders what is ahead soonest first and what has passed newest first", () => {
    const groups = splitCandidateCalls({
      calls: [
        buildCall("next-week", "2026-09-11T10:00:00Z"),
        buildCall("tomorrow", "2026-09-05T10:00:00Z"),
        buildCall("last-month", "2026-08-04T10:00:00Z"),
        buildCall("yesterday", "2026-09-03T10:00:00Z"),
      ],
      now: NOW,
    });
    expect(groups.upcoming.map((call) => call.callId)).toEqual([
      "tomorrow",
      "next-week",
    ]);
    expect(groups.past.map((call) => call.callId)).toEqual([
      "yesterday",
      "last-month",
    ]);
  });
});
