import { describe, expect, test } from "vitest";
import {
  AssessmentActivityStreamStatus,
  LiveActivityMode,
} from "@/lib/enums/assessment-activity";
import { resolveLiveActivityMode } from "@/lib/helpers/assessment-activity/resolve-live-activity-mode";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ALL_STREAM_STATUSES = Object.values(AssessmentActivityStreamStatus);

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveLiveActivityMode", () => {
  test.each(ALL_STREAM_STATUSES)(
    "a hidden page is idle whatever the stream is (%s)",
    (streamStatus) => {
      expect(
        resolveLiveActivityMode({
          isVisible: false,
          isPaused: false,
          streamStatus,
        }),
      ).toBe(LiveActivityMode.Idle);
    },
  );

  test.each(ALL_STREAM_STATUSES)(
    "a paused page is idle whatever the stream is (%s)",
    (streamStatus) => {
      expect(
        resolveLiveActivityMode({
          isVisible: true,
          isPaused: true,
          streamStatus,
        }),
      ).toBe(LiveActivityMode.Idle);
    },
  );

  test.each([
    [AssessmentActivityStreamStatus.Open, LiveActivityMode.Streaming],
    [AssessmentActivityStreamStatus.Connecting, LiveActivityMode.Polling],
    [AssessmentActivityStreamStatus.Down, LiveActivityMode.Polling],
    [AssessmentActivityStreamStatus.Forbidden, LiveActivityMode.Polling],
  ])("a visible page with a %s stream is %s", (streamStatus, mode) => {
    expect(
      resolveLiveActivityMode({
        isVisible: true,
        isPaused: false,
        streamStatus,
      }),
    ).toBe(mode);
  });
});
