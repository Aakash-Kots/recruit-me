import { describe, expect, test } from "vitest";
import { RecordingObservationItem } from "@/lib/enums/capture";
import {
  ObservationVisibility,
  ObservedActivity,
  ObservedApp,
  RecordingObservationWindowOutcome,
} from "@/lib/enums/recording-observations";
import { toObservationRows } from "@/lib/helpers/capture-annotations/to-observation-rows";
import type { NormalizedWindowObservation } from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const OBSERVED: NormalizedWindowObservation = {
  windowKey: "W1",
  rangeStart: "2026-09-28T14:00:00.000Z",
  rangeEnd: "2026-09-28T14:05:00.000Z",
  outcome: RecordingObservationWindowOutcome.Observed,
  visibility: ObservationVisibility.Clear,
  segmentCount: 5,
  items: [
    {
      itemKey: "W1.1",
      rangeStart: "2026-09-28T14:00:00.000Z",
      rangeEnd: "2026-09-28T14:01:00.000Z",
      turnKey: "E:turn_1",
      quote: null,
      value: {
        item: RecordingObservationItem.Step,
        app: ObservedApp.Terminal,
        activity: ObservedActivity.PromptingAgent,
        description: "asked the agent to add a limiter",
      },
    },
    {
      itemKey: "W1.2",
      rangeStart: "2026-09-28T14:02:00.000Z",
      rangeEnd: "2026-09-28T14:02:00.000Z",
      turnKey: null,
      quote: "that test is flaky",
      value: { item: RecordingObservationItem.SaidAloud },
    },
  ],
};

const UNREADABLE: NormalizedWindowObservation = {
  windowKey: "W2",
  rangeStart: "2026-09-28T14:05:00.000Z",
  rangeEnd: "2026-09-28T14:10:00.000Z",
  outcome: RecordingObservationWindowOutcome.Unreadable,
  visibility: ObservationVisibility.Unreadable,
  segmentCount: 5,
  items: [],
};

const FAILED: NormalizedWindowObservation = {
  windowKey: "W3",
  rangeStart: "2026-09-28T14:10:00.000Z",
  rangeEnd: "2026-09-28T14:12:00.000Z",
  outcome: RecordingObservationWindowOutcome.Failed,
  visibility: null,
  segmentCount: 2,
  items: [],
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toObservationRows", () => {
  test("each window's own row comes before its items, in key order", () => {
    const rows = toObservationRows([OBSERVED, UNREADABLE]);

    expect(rows.map(({ itemKey }) => itemKey)).toEqual(["W1", "W1.1", "W1.2", "W2"]);
  });

  test("a window row carries its outcome, visibility and clip count, with no subject", () => {
    const [windowRow] = toObservationRows([OBSERVED]);

    expect(windowRow).toEqual({
      itemKey: "W1",
      subjectKey: null,
      rangeStart: new Date(OBSERVED.rangeStart),
      rangeEnd: new Date(OBSERVED.rangeEnd),
      value: {
        item: RecordingObservationItem.Window,
        outcome: RecordingObservationWindowOutcome.Observed,
        visibility: ObservationVisibility.Clear,
        segmentCount: 5,
      },
      quote: null,
    });
  });

  test("a step's subject is its turn key, and a quote keeps its words", () => {
    const [, stepRow, quoteRow] = toObservationRows([OBSERVED]);

    expect(stepRow).toMatchObject({ subjectKey: "E:turn_1", quote: null });
    expect(quoteRow).toMatchObject({
      subjectKey: null,
      quote: "that test is flaky",
      rangeStart: new Date("2026-09-28T14:02:00.000Z"),
      rangeEnd: new Date("2026-09-28T14:02:00.000Z"),
    });
  });

  test("an unreadable or failed window still gets its one row", () => {
    const rows = toObservationRows([UNREADABLE, FAILED]);

    expect(rows.map(({ value }) => value)).toEqual([
      {
        item: RecordingObservationItem.Window,
        outcome: RecordingObservationWindowOutcome.Unreadable,
        visibility: ObservationVisibility.Unreadable,
        segmentCount: 5,
      },
      {
        item: RecordingObservationItem.Window,
        outcome: RecordingObservationWindowOutcome.Failed,
        visibility: null,
        segmentCount: 2,
      },
    ]);
  });
});
