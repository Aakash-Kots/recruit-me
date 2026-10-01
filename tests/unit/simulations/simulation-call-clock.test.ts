import { addMinutes, addSeconds } from "date-fns";
import { describe, expect, test } from "vitest";
import { SimulationCallEndReason } from "@/lib/enums/simulations";
import {
  SIMULATION_CALL_MAX_CANDIDATE_SILENCE_SECONDS,
  SIMULATION_CALL_WRAP_UP_LEAD_SECONDS,
} from "../../../server/lib/constants/simulations";
import {
  isSimulationSilenceNudgeDue,
  planSimulationCallClock,
} from "../../../server/lib/helpers/simulations/simulation-call-clock";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STARTED_AT = new Date("2026-10-01T10:00:00.000Z");
const MAX_CALL_MINUTES = 8;
const CAP_ENDS_AT = addMinutes(STARTED_AT, MAX_CALL_MINUTES);
const SILENCE_MS = SIMULATION_CALL_MAX_CANDIDATE_SILENCE_SECONDS * 1000;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("planSimulationCallClock", () => {
  test("stops a Test call at its own cap", () => {
    expect(
      planSimulationCallClock({
        startedAt: STARTED_AT,
        maxCallMinutes: MAX_CALL_MINUTES,
        dueAt: null,
      }),
    ).toEqual({
      callCapEndsAt: CAP_ENDS_AT,
      capReason: SimulationCallEndReason.CallCapReached,
      wrapUpAt: addSeconds(CAP_ENDS_AT, -SIMULATION_CALL_WRAP_UP_LEAD_SECONDS),
    });
  });

  test("stops at the call cap when the deadline is later", () => {
    const clock = planSimulationCallClock({
      startedAt: STARTED_AT,
      maxCallMinutes: MAX_CALL_MINUTES,
      dueAt: addMinutes(STARTED_AT, 20),
    });

    expect(clock.callCapEndsAt).toEqual(CAP_ENDS_AT);
    expect(clock.capReason).toBe(SimulationCallEndReason.CallCapReached);
  });

  test("stops at the deadline when it comes before the call cap", () => {
    const dueAt = addMinutes(STARTED_AT, 5);
    const clock = planSimulationCallClock({
      startedAt: STARTED_AT,
      maxCallMinutes: MAX_CALL_MINUTES,
      dueAt,
    });

    expect(clock).toEqual({
      callCapEndsAt: dueAt,
      capReason: SimulationCallEndReason.TimeExpired,
      wrapUpAt: addSeconds(dueAt, -SIMULATION_CALL_WRAP_UP_LEAD_SECONDS),
    });
  });

  test("gives a tie to the deadline", () => {
    const clock = planSimulationCallClock({
      startedAt: STARTED_AT,
      maxCallMinutes: MAX_CALL_MINUTES,
      dueAt: CAP_ENDS_AT,
    });

    expect(clock.callCapEndsAt).toEqual(CAP_ENDS_AT);
    expect(clock.capReason).toBe(SimulationCallEndReason.TimeExpired);
  });

  test("never schedules the wrap-up before the call starts", () => {
    const dueAt = addSeconds(
      STARTED_AT,
      SIMULATION_CALL_WRAP_UP_LEAD_SECONDS / 2,
    );
    const clock = planSimulationCallClock({
      startedAt: STARTED_AT,
      maxCallMinutes: MAX_CALL_MINUTES,
      dueAt,
    });

    expect(clock.wrapUpAt).toEqual(STARTED_AT);
    expect(clock.callCapEndsAt).toEqual(dueAt);
  });

  test("never schedules the wrap-up after a deadline that has already passed", () => {
    const dueAt = addMinutes(STARTED_AT, -1);
    const clock = planSimulationCallClock({
      startedAt: STARTED_AT,
      maxCallMinutes: MAX_CALL_MINUTES,
      dueAt,
    });

    expect(clock.wrapUpAt).toEqual(dueAt);
    expect(clock.capReason).toBe(SimulationCallEndReason.TimeExpired);
  });
});

describe("isSimulationSilenceNudgeDue", () => {
  test("nudges once the candidate has been silent for the threshold", () => {
    expect(
      isSimulationSilenceNudgeDue({
        nowMs: 10_000 + SILENCE_MS,
        lastActivityMs: 10_000,
        lastNudgeMs: null,
        isPersonaSpeaking: false,
      }),
    ).toBe(true);
  });

  test("waits while the silence is just under the threshold", () => {
    expect(
      isSimulationSilenceNudgeDue({
        nowMs: 10_000 + SILENCE_MS - 1,
        lastActivityMs: 10_000,
        lastNudgeMs: null,
        isPersonaSpeaking: false,
      }),
    ).toBe(false);
  });

  test("never nudges while the persona is speaking", () => {
    expect(
      isSimulationSilenceNudgeDue({
        nowMs: 10_000 + SILENCE_MS * 3,
        lastActivityMs: 10_000,
        lastNudgeMs: null,
        isPersonaSpeaking: true,
      }),
    ).toBe(false);
  });

  test("counts the window from the last nudge, not the last words", () => {
    const lastNudgeMs = 10_000 + SILENCE_MS;

    expect(
      isSimulationSilenceNudgeDue({
        nowMs: lastNudgeMs + SILENCE_MS - 1,
        lastActivityMs: 10_000,
        lastNudgeMs,
        isPersonaSpeaking: false,
      }),
    ).toBe(false);
    expect(
      isSimulationSilenceNudgeDue({
        nowMs: lastNudgeMs + SILENCE_MS,
        lastActivityMs: 10_000,
        lastNudgeMs,
        isPersonaSpeaking: false,
      }),
    ).toBe(true);
  });
});
