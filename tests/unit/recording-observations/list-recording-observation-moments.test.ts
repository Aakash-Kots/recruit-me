import { describe, expect, test } from "vitest";
import {
  DECISION_POINT_SOURCE_LABELS,
  OBSERVED_ACTIVITY_LABELS,
} from "@/lib/constants/recording-observations";
import {
  DecisionPointSource,
  ObservedActivity,
  ReviewDepth,
} from "@/lib/enums/recording-observations";
import { listRecordingObservationMoments } from "@/lib/helpers/recording-observations/list-recording-observation-moments";
import { at } from "./_recording-observation-fixtures";
import {
  decision,
  iso,
  observation,
  step,
  unhookedMoment,
} from "./_stored-observation-fixtures";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("listRecordingObservationMoments", () => {
  test("lists every kind of moment in window order, then item order within a window", () => {
    const first = {
      ...observation({
        ordinal: 1,
        start: 0,
        end: 600,
        steps: [step({ key: "O:1.1", start: 10, end: 60, activity: ObservedActivity.ReadingBrief })],
        decisions: [decision({ key: "O:1.2", asked: 5, reviewDepth: ReviewDepth.Read })],
        unhookedAgentMoments: [
          unhookedMoment({ key: "O:1.3", seconds: 70, reviewDepth: ReviewDepth.None }),
        ],
      }),
      saidAloud: [{ key: "O:1.4", at: iso(80), note: "checking the types" }],
      notable: [{ key: "O:1.5", at: iso(90), note: "opened the docs" }],
    };
    const second = observation({
      ordinal: 2,
      start: 600,
      end: 1200,
      steps: [step({ key: "O:2.1", start: 610, end: 700, activity: ObservedActivity.RunningTests })],
    });

    const moments = listRecordingObservationMoments([first, second]);

    expect(moments.map((moment) => moment.key)).toEqual([
      "O:1.1",
      "O:1.2",
      "O:1.3",
      "O:1.4",
      "O:1.5",
      "O:2.1",
    ]);
    expect(moments[0]).toEqual({
      key: "O:1.1",
      at: at(10),
      label: `${OBSERVED_ACTIVITY_LABELS[ObservedActivity.ReadingBrief]}: step O:1.1`,
    });
    expect(moments[1]).toEqual({
      key: "O:1.2",
      at: at(5),
      label: `${DECISION_POINT_SOURCE_LABELS[DecisionPointSource.Edit]}: src/app.ts`,
    });
    expect(moments[2]?.label).toBe("Agent (Bash), seen on screen: ran a command");
    expect(moments[3]?.label).toBe("Said aloud: checking the types");
    expect(moments[4]?.label).toBe("opened the docs");
  });

  test("labels a decision with no path or tool by its source alone", () => {
    const review = {
      ...decision({
        key: "O:1.1",
        asked: 5,
        source: DecisionPointSource.PostTurnReview,
        reviewDepth: ReviewDepth.Glance,
      }),
      paths: [],
    };

    const [moment] = listRecordingObservationMoments([
      observation({ ordinal: 1, start: 0, end: 600, decisions: [review] }),
    ]);

    expect(moment?.label).toBe(DECISION_POINT_SOURCE_LABELS[DecisionPointSource.PostTurnReview]);
  });
});
