import { describe, expect, test } from "vitest";
import { DecisionPointSource } from "@/lib/enums/recording-observations";
import { buildRecordingObservationWindows } from "@/lib/helpers/recording-observations/build-recording-observation-windows";
import { selectRecordingObservationWindows } from "@/lib/helpers/recording-observations/select-recording-observation-windows";
import type { DecisionPoint } from "@/lib/types/recording-observations";
import { at, contiguousSegments, SESSION_ID } from "./_recording-observation-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Six five-minute windows keyed seg_0, seg_5, …, seg_25. */
const WINDOWS = buildRecordingObservationWindows({ segments: contiguousSegments(30) });

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A decision point in the window with the given key; only its window matters here. */
function decisionIn(windowKey: string): DecisionPoint {
  return {
    source: DecisionPointSource.PostTurnReview,
    key: `D_${windowKey}`,
    windowKey,
    agentSessionId: SESSION_ID,
    askedAt: at(0),
    answeredAt: null,
    latencyMs: null,
    visibleUntil: at(0),
    truncated: true,
    appliedEditCount: 1,
    paths: [],
  };
}

/** The ordinals a selection kept. */
function keptOrdinals(maxWindows: number, decisionPoints: DecisionPoint[]): number[] {
  return selectRecordingObservationWindows({ windows: WINDOWS, decisionPoints, maxWindows })
    .windows.map((window) => window.ordinal);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("selectRecordingObservationWindows", () => {
  test("keeps every window under the cap", () => {
    expect(
      selectRecordingObservationWindows({ windows: WINDOWS, decisionPoints: [], maxWindows: 6 }),
    ).toEqual({ windows: WINDOWS, omittedWindowCount: 0 });
  });

  test("keeps windows with decisions, then spreads the rest, in ordinal order", () => {
    const selection = selectRecordingObservationWindows({
      windows: WINDOWS,
      decisionPoints: [decisionIn("seg_25"), decisionIn("seg_20"), decisionIn("seg_20")],
      maxWindows: 3,
    });

    expect(selection.windows.map((window) => window.ordinal)).toEqual([3, 5, 6]);
    expect(selection.omittedWindowCount).toBe(3);
  });

  test("spreads evenly across the decision windows when they alone overflow", () => {
    expect(
      keptOrdinals(2, [
        decisionIn("seg_0"),
        decisionIn("seg_5"),
        decisionIn("seg_10"),
        decisionIn("seg_15"),
      ]),
    ).toEqual([2, 4]);
  });

  test("with no decisions it spreads across the whole recording", () => {
    expect(keptOrdinals(3, [])).toEqual([2, 4, 6]);
  });
});
