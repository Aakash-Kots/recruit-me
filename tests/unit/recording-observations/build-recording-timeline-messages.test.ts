import { describe, expect, test } from "vitest";
import { RECORDING_TIMELINE_INPUT_CHARS } from "@/lib/constants/recording-observations";
import { MessageRole } from "@/lib/enums/ai";
import { RecordingGapReason } from "@/lib/enums/assessment-recordings";
import {
  ObservedActivity,
  ObservedApp,
} from "@/lib/enums/recording-observations";
import { buildRecordingTimelineMessages } from "@/lib/helpers/recording-observations/build-recording-timeline-messages";
import type { StoredWindowObservation } from "@/lib/types/recording-observations";
import { gap, iso, observation, step } from "./_stored-observation-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const OBSERVATIONS: StoredWindowObservation[] = [
  observation({
    ordinal: 1,
    start: 0,
    end: 300,
    steps: [
      step({
        key: "O:1.1",
        start: 0,
        end: 60,
        activity: ObservedActivity.ReadingBrief,
        app: ObservedApp.Browser,
        description: "reads the brief",
      }),
      step({
        key: "O:1.2",
        start: 200,
        end: 300,
        activity: ObservedActivity.EditingCode,
        description: "types <b>",
      }),
    ],
  }),
];

const LONG_DESCRIPTION = "x".repeat(200);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The user turn's text. */
function userContent(
  observations: StoredWindowObservation[],
  failures: string[] = [],
): string {
  const { messages } = buildRecordingTimelineMessages({
    observations,
    gaps: [],
    failures,
  });
  const content = messages[1]?.content;
  return typeof content === "string" ? content : "";
}

/** One window of `count` steps with long descriptions, cycling through `activities` in runs of `runLength`. */
function longWindow(
  count: number,
  runLength: number,
  activities: ObservedActivity[],
): StoredWindowObservation {
  return observation({
    ordinal: 1,
    start: 0,
    end: count * 10,
    steps: Array.from({ length: count }, (_, index) =>
      step({
        key: `O:1.${index + 1}`,
        start: index * 10,
        end: index * 10 + 10,
        activity:
          activities[Math.floor(index / runLength) % activities.length] ??
          ObservedActivity.Other,
        description: LONG_DESCRIPTION,
      }),
    ),
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildRecordingTimelineMessages", () => {
  test("each step line carries its key, bounds, app, activity and quoted description", () => {
    const { messages, shownSteps } = buildRecordingTimelineMessages({
      observations: OBSERVATIONS,
      gaps: [],
      failures: [],
    });

    expect(messages.map((message) => message.role)).toEqual([
      MessageRole.System,
      MessageRole.User,
    ]);
    expect(messages[1]?.content).toBe(
      [
        "<steps>",
        `O:1.1  ${iso(0)} → ${iso(60)}  browser  reading_brief  "reads the brief"`,
        `O:1.2  ${iso(200)} → ${iso(300)}  editor  editing_code  "types \\u003cb\\u003e"`,
        "</steps>",
      ].join("\n"),
    );
    expect(shownSteps.map((shown) => shown.key)).toEqual(["O:1.1", "O:1.2"]);
  });

  test("recording gaps are listed between the steps in time order", () => {
    const { messages } = buildRecordingTimelineMessages({
      observations: OBSERVATIONS,
      gaps: [
        gap({ start: 60, end: 200, reason: RecordingGapReason.PageClosed }),
      ],
      failures: [],
    });

    expect(String(messages[1]?.content).split("\n")[2]).toBe(
      `— recording gap ${iso(60)} → ${iso(200)}: Page reloaded —`,
    );
  });

  test("past the input cap, adjacent steps of one activity merge, keeping the first key", () => {
    const window = longWindow(300, 3, [
      ObservedActivity.EditingCode,
      ObservedActivity.RunningTests,
    ]);

    const { messages, shownSteps } = buildRecordingTimelineMessages({
      observations: [window],
      gaps: [],
      failures: [],
    });

    expect(shownSteps).toHaveLength(100);
    expect(shownSteps[0]).toMatchObject({
      key: "O:1.1",
      startedAt: iso(0),
      endedAt: iso(30),
      activity: ObservedActivity.EditingCode,
    });
    expect(shownSteps[1]).toMatchObject({
      key: "O:1.4",
      startedAt: iso(30),
      endedAt: iso(60),
    });
    const content = String(messages[1]?.content);
    expect(content.length).toBeLessThanOrEqual(
      RECORDING_TIMELINE_INPUT_CHARS + 100,
    );
    expect(content).toContain(LONG_DESCRIPTION);
    expect(content).not.toContain("O:1.2 ");
  });

  test("a merged run never spans a recording gap", () => {
    const window = longWindow(300, 300, [ObservedActivity.EditingCode]);

    const { shownSteps } = buildRecordingTimelineMessages({
      observations: [window],
      gaps: [gap({ start: 1_495, end: 1_500 })],
      failures: [],
    });

    expect(shownSteps.map((shown) => shown.key)).toEqual(["O:1.1", "O:1.151"]);
    expect(shownSteps[0]?.endedAt).toBe(iso(1_500));
  });

  test("when merging still overflows, descriptions are dropped", () => {
    const window = longWindow(300, 1, [
      ObservedActivity.EditingCode,
      ObservedActivity.RunningTests,
    ]);

    const { messages, shownSteps } = buildRecordingTimelineMessages({
      observations: [window],
      gaps: [],
      failures: [],
    });

    expect(shownSteps).toHaveLength(300);
    const content = String(messages[1]?.content);
    expect(content).not.toContain(LONG_DESCRIPTION);
    expect(content).toContain(
      `O:1.300  ${iso(2_990)} → ${iso(3_000)}  editor  running_tests\n`,
    );
  });

  test("the first attempt carries no problems block", () => {
    expect(userContent(OBSERVATIONS)).not.toContain(
      "<previous_timeline_problems>",
    );
  });

  test("a retry leads with the previous failures, tag delimiters escaped", () => {
    const content = userContent(OBSERVATIONS, [
      "Phase 1 cites O:9.9, which <steps> never listed.",
      "Phase 2 sits inside a recording gap.",
    ]);

    expect(content.split("\n<steps>\n")[0]).toBe(
      [
        "<previous_timeline_problems>",
        "Your previous timeline failed these checks. Fix every one.",
        "- Phase 1 cites O:9.9, which \\u003csteps\\u003e never listed.",
        "- Phase 2 sits inside a recording gap.",
        "</previous_timeline_problems>",
        "",
      ].join("\n"),
    );
  });
});
