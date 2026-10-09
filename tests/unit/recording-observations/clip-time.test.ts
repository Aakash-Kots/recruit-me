import { describe, expect, test } from "vitest";
import {
  toClipTimeLabel,
  toWallClockMs,
} from "@/lib/helpers/recording-observations/clip-time";
import type { RecordingObservationClip } from "@/lib/types/recording-observations";
import { at, clip } from "./_recording-observation-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Two clips with a two-second seam between them, inside the gap tolerance.
const CLIPS: RecordingObservationClip[] = [
  clip({ index: 1, segmentId: "a", start: 0 }),
  clip({ index: 2, segmentId: "b", start: 62 }),
];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toClipTimeLabel", () => {
  test("floors to the second within a clip", () => {
    expect(
      toClipTimeLabel({ clips: CLIPS, at: new Date(at(31).getTime() + 900) }),
    ).toBe("Clip 1 @ 00:31");
  });

  test("a clip's end opens the next clip", () => {
    expect(toClipTimeLabel({ clips: CLIPS, at: at(60) })).toBe(
      "Clip 2 @ 00:00",
    );
  });

  test("an instant in the seam between clips snaps to the next clip's start", () => {
    expect(toClipTimeLabel({ clips: CLIPS, at: at(61) })).toBe(
      "Clip 2 @ 00:00",
    );
  });

  test("an instant past the last clip clamps to its end", () => {
    expect(toClipTimeLabel({ clips: CLIPS, at: at(500) })).toBe(
      "Clip 2 @ 01:00",
    );
  });

  test("an instant before the first clip clamps to its start", () => {
    expect(toClipTimeLabel({ clips: CLIPS, at: at(-30) })).toBe(
      "Clip 1 @ 00:00",
    );
  });

  test("a window without clips labels the start of clip one", () => {
    expect(toClipTimeLabel({ clips: [], at: at(10) })).toBe("Clip 1 @ 00:00");
  });
});

describe("toWallClockMs", () => {
  test("an offset lands on the wall clock from its own clip's start", () => {
    expect(toWallClockMs({ clips: CLIPS, clip: 2, offset: "00:30" })).toBe(
      at(92).getTime(),
    );
  });

  test("surrounding space is ignored and fractional seconds truncate", () => {
    expect(toWallClockMs({ clips: CLIPS, clip: 1, offset: " 00:10.9 " })).toBe(
      at(10).getTime(),
    );
  });

  test("an offset past the clip's end clamps to it", () => {
    expect(toWallClockMs({ clips: CLIPS, clip: 1, offset: "09:59" })).toBe(
      at(60).getTime(),
    );
  });

  test("an unknown clip or a malformed offset is null", () => {
    expect(toWallClockMs({ clips: CLIPS, clip: 3, offset: "00:10" })).toBeNull();
    expect(toWallClockMs({ clips: CLIPS, clip: 1, offset: "00:60" })).toBeNull();
    expect(toWallClockMs({ clips: CLIPS, clip: 1, offset: "0:5" })).toBeNull();
    expect(toWallClockMs({ clips: CLIPS, clip: 1, offset: "abc" })).toBeNull();
  });
});
