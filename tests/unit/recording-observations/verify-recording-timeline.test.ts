import { describe, expect, test } from "vitest";
import { ObservedActivity } from "@/lib/enums/recording-observations";
import { verifyRecordingTimeline } from "@/lib/helpers/recording-observations/verify-recording-timeline";
import type { RecordingTimeline } from "@/lib/schemas";
import type { StampedRecordingGap } from "@/lib/types/assessment-recordings";
import { gap, iso, step } from "./_stored-observation-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PhaseInput = {
  start: number;
  end: number;
  keys: string[];
};

type VerifyInput = {
  phases: PhaseInput[];
  gaps?: StampedRecordingGap[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STEPS = [
  step({
    key: "O:1.1",
    start: 0,
    end: 60,
    activity: ObservedActivity.ReadingBrief,
  }),
  step({
    key: "O:1.2",
    start: 60,
    end: 180,
    activity: ObservedActivity.ExploringCode,
  }),
  step({
    key: "O:2.1",
    start: 300,
    end: 420,
    activity: ObservedActivity.EditingCode,
  }),
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One timeline phase over seconds after the fixture epoch. */
function phase({
  start,
  end,
  keys,
}: PhaseInput): RecordingTimeline["phases"][number] {
  return {
    title: "Phase",
    startedAt: iso(start),
    endedAt: iso(end),
    summary: "Something happened.",
    observationKeys: keys,
  };
}

/** The verifier's complaints about a timeline over the fixture steps. */
function verify({ phases, gaps = [] }: VerifyInput): string[] {
  return verifyRecordingTimeline({
    timeline: { phases: phases.map(phase) },
    shownSteps: STEPS,
    gaps,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("verifyRecordingTimeline", () => {
  test("a timeline that follows every rule verifies", () => {
    expect(
      verify({
        phases: [
          { start: 0, end: 180, keys: ["O:1.1", "O:1.2"] },
          { start: 300, end: 420, keys: ["O:2.1"] },
        ],
        gaps: [gap({ start: 200, end: 290 })],
      }),
    ).toEqual([]);
  });

  test("bounds a few seconds off their steps, or overlapping slightly, still verify", () => {
    expect(
      verify({
        phases: [
          { start: 3, end: 177, keys: ["O:1.1", "O:1.2"] },
          { start: 173, end: 418, keys: ["O:2.1"] },
        ],
      }),
    ).toEqual([]);
  });

  test("a key the steps never listed is named", () => {
    expect(
      verify({ phases: [{ start: 0, end: 60, keys: ["O:1.1", "O:9.9"] }] }),
    ).toEqual(["Phase 1 cites O:9.9, which <steps> never listed."]);
  });

  test("a phase that does not end after it starts is flagged", () => {
    expect(
      verify({ phases: [{ start: 60, end: 60, keys: ["O:9.9"] }] }),
    ).toContain("Phase 1 does not end after it starts.");
  });

  test("a phase starting well before the previous one ends is flagged", () => {
    expect(
      verify({
        phases: [
          { start: 0, end: 180, keys: ["O:1.1"] },
          { start: 170, end: 420, keys: ["O:2.1"] },
        ],
      }),
    ).toEqual(["Phase 2 starts before phase 1 ends."]);
  });

  test("a phase that does not cover the steps it cites is flagged with their span", () => {
    expect(
      verify({ phases: [{ start: 0, end: 100, keys: ["O:1.1", "O:1.2"] }] }),
    ).toEqual([
      `Phase 1 does not cover the steps it cites, which run ${iso(0)} → ${iso(180)}.`,
    ]);
  });

  test("a phase inside a recording gap is flagged", () => {
    expect(
      verify({
        phases: [{ start: 205, end: 280, keys: ["O:9.9"] }],
        gaps: [gap({ start: 200, end: 290 })],
      }),
    ).toContain("Phase 1 sits inside a recording gap.");
  });
});
