import { describe, expect, test } from "vitest";
import { CallKind, CallStatus } from "@/lib/enums/calls";
import { isCallAwaitingOutcome } from "@/lib/helpers/calls/is-call-awaiting-outcome";
import type { CallView } from "@/lib/types/calls";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NOW = new Date("2026-09-04T10:00:00Z");

/** A 45-minute call with the given status and start; nothing else changes the rule. */
function buildCall(status: CallStatus, isoScheduledAt: string): CallView {
  return {
    callId: "c1",
    leadId: "l1",
    kind: CallKind.Technical,
    status,
    scheduledAt: new Date(isoScheduledAt),
    durationMinutes: 45,
    meetingUrl: "https://example.com/room",
    summary: null,
    participants: [],
    scheduledByName: "Ada Chen",
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("isCallAwaitingOutcome", () => {
  test("leaves a scheduled call that has not started alone", () => {
    const call = buildCall(CallStatus.Scheduled, "2026-09-05T10:00:00Z");
    expect(isCallAwaitingOutcome({ call, now: NOW })).toBe(false);
  });

  test("leaves a scheduled call that started but is still within its duration alone", () => {
    const call = buildCall(CallStatus.Scheduled, "2026-09-04T09:30:00Z");
    expect(isCallAwaitingOutcome({ call, now: NOW })).toBe(false);
  });

  test("leaves a scheduled call ending exactly now alone", () => {
    const call = buildCall(CallStatus.Scheduled, "2026-09-04T09:15:00Z");
    expect(isCallAwaitingOutcome({ call, now: NOW })).toBe(false);
  });

  test("flags a scheduled call whose end time has passed", () => {
    const call = buildCall(CallStatus.Scheduled, "2026-09-04T09:14:00Z");
    expect(isCallAwaitingOutcome({ call, now: NOW })).toBe(true);
  });

  test.each([CallStatus.Completed, CallStatus.Cancelled, CallStatus.NoShow])(
    "never flags a %s call, however long ago it ended",
    (status) => {
      const call = buildCall(status, "2026-08-04T10:00:00Z");
      expect(isCallAwaitingOutcome({ call, now: NOW })).toBe(false);
    },
  );
});
