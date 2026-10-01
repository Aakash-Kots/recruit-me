import { describe, expect, test } from "vitest";
import { toClipTimeLabel } from "@/lib/helpers/recording-observations/to-clip-time-label";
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
