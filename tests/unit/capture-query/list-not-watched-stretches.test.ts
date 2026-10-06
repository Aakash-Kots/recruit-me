import { describe, expect, test } from "vitest";
import {
  CaptureNotWatchedReason,
  CaptureWindowRangeKind,
} from "@/lib/enums/capture-query";
import { RecordingObservationWindowOutcome } from "@/lib/enums/recording-observations";
import { listNotWatchedStretches } from "@/lib/helpers/capture-query/list-not-watched-stretches";
import { listObservationItems } from "@/lib/helpers/capture-query/list-observation-items";
import type {
  CaptureNotWatchedStretch,
  CaptureObservationItem,
  CaptureTimeRange,
} from "@/lib/types/capture-query";
import {
  at,
  OBSERVATION_RUN,
  observation,
  observationId,
  toCaptureView,
  windowValue,
} from "./_capture-view-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WindowInput = {
  start: number;
  end: number;
  outcome: RecordingObservationWindowOutcome;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A time range between two fixture offsets, in seconds. */
function range(from: number, to: number): CaptureTimeRange {
  return { kind: CaptureWindowRangeKind.Time, from: at(from), to: at(to) };
}

/** Recording windows as the observation items a view narrows them to. */
async function toItems(
  windows: readonly WindowInput[],
): Promise<CaptureObservationItem[]> {
  const view = await toCaptureView(
    {},
    {
      annotationRuns: [OBSERVATION_RUN],
      annotations: windows.map(({ start, end, outcome }, index) =>
        observation({
          id: observationId(index + 1),
          start,
          end,
          value: windowValue(outcome),
        }),
      ),
    },
  );
  return listObservationItems(view);
}

/** Each stretch as `<reason>@<from>-<to>`, in fixture seconds. */
function summarize(stretches: readonly CaptureNotWatchedStretch[]): string[] {
  const toSeconds = (instant: Date) =>
    (instant.getTime() - at(0).getTime()) / 1_000;
  return stretches.map(
    ({ reason, startedAt, endedAt }) =>
      `${reason}@${toSeconds(startedAt)}-${toSeconds(endedAt)}`,
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("listNotWatchedStretches", () => {
  test("without a run the whole range is one stretch, however short", () => {
    expect(
      summarize(
        listNotWatchedStretches({
          range: range(0, 5),
          items: [],
          hasRun: false,
        }),
      ),
    ).toEqual([`${CaptureNotWatchedReason.NoObservationRun}@0-5`]);
  });

  test("a run with no windows leaves the range not covered", () => {
    expect(
      summarize(
        listNotWatchedStretches({
          range: range(0, 90),
          items: [],
          hasRun: true,
        }),
      ),
    ).toEqual([`${CaptureNotWatchedReason.NotCovered}@0-90`]);
  });

  test("each unwatched piece gets its reason, and an observed window wins where they overlap", async () => {
    const items = await toItems([
      {
        start: 0,
        end: 60,
        outcome: RecordingObservationWindowOutcome.Observed,
      },
      {
        start: 50,
        end: 120,
        outcome: RecordingObservationWindowOutcome.Unreadable,
      },
      {
        start: 120,
        end: 180,
        outcome: RecordingObservationWindowOutcome.Failed,
      },
      {
        start: 240,
        end: 300,
        outcome: RecordingObservationWindowOutcome.Observed,
      },
    ]);

    expect(
      summarize(
        listNotWatchedStretches({ range: range(0, 300), items, hasRun: true }),
      ),
    ).toEqual([
      `${CaptureNotWatchedReason.WindowUnreadable}@60-120`,
      `${CaptureNotWatchedReason.WindowFailed}@120-180`,
      `${CaptureNotWatchedReason.NotCovered}@180-240`,
    ]);
  });

  test("neighbouring pieces with one reason merge, and a sliver under 30 s is dropped", async () => {
    const items = await toItems([
      {
        start: 0,
        end: 40,
        outcome: RecordingObservationWindowOutcome.Unreadable,
      },
      {
        start: 40,
        end: 80,
        outcome: RecordingObservationWindowOutcome.Unreadable,
      },
      {
        start: 80,
        end: 200,
        outcome: RecordingObservationWindowOutcome.Observed,
      },
    ]);

    expect(
      summarize(
        listNotWatchedStretches({ range: range(0, 210), items, hasRun: true }),
      ),
    ).toEqual([`${CaptureNotWatchedReason.WindowUnreadable}@0-80`]);
  });
});
