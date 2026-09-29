import { describe, expect, test } from "vitest";
import {
  OBSERVED_ACTIVITY_LABELS,
  RECORDING_TIMELINE_MAX_PHASES,
} from "@/lib/constants/recording-observations";
import {
  ObservedActivity,
  RecordingTimelineSource,
} from "@/lib/enums/recording-observations";
import { buildFallbackRecordingTimeline } from "@/lib/helpers/recording-observations/build-fallback-recording-timeline";
import { gap, iso, observation, step } from "./_stored-observation-fixtures";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildFallbackRecordingTimeline", () => {
  test("consecutive steps of one activity group into a phase titled by its label, across windows", () => {
    const timeline = buildFallbackRecordingTimeline({
      observations: [
        observation({
          ordinal: 2,
          start: 300,
          end: 600,
          steps: [
            step({
              key: "O:2.1",
              start: 300,
              end: 400,
              activity: ObservedActivity.EditingCode,
              description: "edits the handler",
            }),
          ],
        }),
        observation({
          ordinal: 1,
          start: 0,
          end: 300,
          steps: [
            step({
              key: "O:1.1",
              start: 0,
              end: 120,
              activity: ObservedActivity.ExploringCode,
              description: "opens the router",
            }),
            step({
              key: "O:1.2",
              start: 120,
              end: 200,
              activity: ObservedActivity.EditingCode,
              description: "adds a route",
            }),
            step({
              key: "O:1.3",
              start: 200,
              end: 300,
              activity: ObservedActivity.EditingCode,
              description: "",
            }),
          ],
        }),
      ],
      gaps: [],
    });

    expect(timeline).toEqual({
      source: RecordingTimelineSource.Fallback,
      phases: [
        {
          title: OBSERVED_ACTIVITY_LABELS[ObservedActivity.ExploringCode],
          startedAt: iso(0),
          endedAt: iso(120),
          summary: "opens the router",
          observationKeys: ["O:1.1"],
        },
        {
          title: OBSERVED_ACTIVITY_LABELS[ObservedActivity.EditingCode],
          startedAt: iso(120),
          endedAt: iso(400),
          summary: "adds a route; edits the handler",
          observationKeys: ["O:1.2", "O:1.3", "O:2.1"],
        },
      ],
    });
  });

  test("a recording gap between two steps of one activity breaks the phase", () => {
    const timeline = buildFallbackRecordingTimeline({
      observations: [
        observation({
          ordinal: 1,
          start: 0,
          end: 600,
          steps: [
            step({
              key: "O:1.1",
              start: 0,
              end: 200,
              activity: ObservedActivity.Debugging,
            }),
            step({
              key: "O:1.2",
              start: 400,
              end: 600,
              activity: ObservedActivity.Debugging,
            }),
          ],
        }),
      ],
      gaps: [gap({ start: 200, end: 400 })],
    });

    expect(timeline.phases.map((phase) => phase.observationKeys)).toEqual([
      ["O:1.1"],
      ["O:1.2"],
    ]);
    expect(timeline.phases.map((phase) => phase.title)).toEqual([
      OBSERVED_ACTIVITY_LABELS[ObservedActivity.Debugging],
      OBSERVED_ACTIVITY_LABELS[ObservedActivity.Debugging],
    ]);
  });

  test("a phase whose steps carry no description is summarised by its title", () => {
    const timeline = buildFallbackRecordingTimeline({
      observations: [
        observation({
          ordinal: 1,
          start: 0,
          end: 300,
          steps: [
            step({
              key: "O:1.1",
              start: 0,
              end: 300,
              activity: ObservedActivity.Idle,
              description: "",
            }),
          ],
        }),
      ],
      gaps: [],
    });

    expect(timeline.phases[0]?.summary).toBe(OBSERVED_ACTIVITY_LABELS[ObservedActivity.Idle]);
  });

  test("never has more phases than the cap, and keeps every step in order", () => {
    const activities = [
      ObservedActivity.EditingCode,
      ObservedActivity.RunningTests,
    ];
    const steps = Array.from({ length: 30 }, (_, index) =>
      step({
        key: `O:1.${index + 1}`,
        start: index * 60,
        end: index * 60 + 30 + (index % 4) * 5,
        activity: activities[index % 2] ?? ObservedActivity.Other,
      }),
    );

    const timeline = buildFallbackRecordingTimeline({
      observations: [observation({ ordinal: 1, start: 0, end: 1_800, steps })],
      gaps: [],
    });

    expect(timeline.phases.length).toBe(RECORDING_TIMELINE_MAX_PHASES);
    expect(timeline.phases.flatMap((phase) => phase.observationKeys)).toEqual(
      steps.map((each) => each.key),
    );
    expect(timeline.phases[0]?.startedAt).toBe(iso(0));
    expect(timeline.phases.at(-1)?.endedAt).toBe(steps.at(-1)?.endedAt);
  });

  test("a recording with no steps has no phases", () => {
    expect(
      buildFallbackRecordingTimeline({ observations: [], gaps: [] }),
    ).toEqual({
      source: RecordingTimelineSource.Fallback,
      phases: [],
    });
  });
});
