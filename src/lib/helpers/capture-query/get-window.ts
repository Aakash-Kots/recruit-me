import { CaptureAnnotationKind } from "@/lib/enums/capture";
import {
  CaptureEvidenceKeyKind,
  CaptureWindowRangeKind,
  CaptureWindowRowKind,
} from "@/lib/enums/capture-query";
import {
  CaptureQueryKeyNotFoundError,
  CaptureQueryRangeInvalidError,
} from "@/lib/errors/capture";
import { parseCaptureKey } from "@/lib/helpers/capture-query/capture-evidence-key";
import {
  compareCaptureQueryPositions,
  parseCaptureQueryCursor,
  toCaptureWindowRowPosition,
} from "@/lib/helpers/capture-query/capture-query-cursor";
import { listCaptureWindowRows } from "@/lib/helpers/capture-query/list-capture-window-rows";
import { listNotWatchedStretches } from "@/lib/helpers/capture-query/list-not-watched-stretches";
import { listObservationItems } from "@/lib/helpers/capture-query/list-observation-items";
import type { AgentTurnRow } from "@/lib/types/capture";
import type {
  CaptureTimeRange,
  CaptureView,
  CaptureWindowInclude,
  CaptureWindowRange,
  CaptureWindowRow,
} from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type GetWindowInput = {
  view: CaptureView;
  range: CaptureWindowRange;
  include: CaptureWindowInclude;
  /** The position of the first row to return; null starts at the range's start. */
  cursor: string | null;
};

type FindTurnInput = {
  view: CaptureView;
  turnKey: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The turn an `E:` key names; throws when the view holds no such turn. */
function findTurn({ view, turnKey }: FindTurnInput): AgentTurnRow {
  const ref = parseCaptureKey(turnKey);
  const found =
    ref?.kind === CaptureEvidenceKeyKind.Event
      ? view.rows.turns.find(({ id }) => id === ref.id)
      : undefined;
  if (found === undefined) throw new CaptureQueryKeyNotFoundError();
  return found;
}

// A turn range reads from the first turn's start to the last turn's end, or its
// start while it's still open, as a time range does.
/** The time range a window range covers; throws on unknown turns or ends out of order. */
function toTimeRange(
  view: CaptureView,
  range: CaptureWindowRange,
): CaptureTimeRange {
  if (range.kind === CaptureWindowRangeKind.Time) {
    if (range.from.getTime() > range.to.getTime()) {
      throw new CaptureQueryRangeInvalidError();
    }
    return range;
  }
  const fromTurn = findTurn({ view, turnKey: range.fromTurnKey });
  const toTurn =
    range.toTurnKey === null
      ? fromTurn
      : findTurn({ view, turnKey: range.toTurnKey });
  if (toTurn.startedAt.getTime() < fromTurn.startedAt.getTime()) {
    throw new CaptureQueryRangeInvalidError();
  }
  return {
    kind: CaptureWindowRangeKind.Time,
    from: fromTurn.startedAt,
    to: toTurn.endedAt ?? toTurn.startedAt,
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Overlap, not containment: a turn that began before the range still explains it.
/** Every row of a view that overlaps a range, in time order, nested under its turn, from a cursor on. */
export function getWindow({
  view,
  range,
  include,
  cursor,
}: GetWindowInput): CaptureWindowRow[] {
  const timeRange = toTimeRange(view, range);
  const fromMs = timeRange.from.getTime();
  const toMs = timeRange.to.getTime();
  const notWatched = include.observations
    ? listNotWatchedStretches({
        range: timeRange,
        items: listObservationItems(view),
        hasRun: view.annotationRuns.some(
          ({ kind }) => kind === CaptureAnnotationKind.RecordingObservation,
        ),
      }).map(
        (row): CaptureWindowRow => ({
          kind: CaptureWindowRowKind.NotWatched,
          row,
          startedAt: row.startedAt,
          endedAt: row.endedAt,
          depth: 0,
        }),
      )
    : [];
  const start = cursor === null ? null : parseCaptureQueryCursor(cursor);

  return [
    ...listCaptureWindowRows({ view, include }).filter(
      ({ startedAt, endedAt }) =>
        startedAt.getTime() <= toMs && endedAt.getTime() >= fromMs,
    ),
    ...notWatched,
  ]
    .map((windowRow) => ({
      windowRow,
      position: toCaptureWindowRowPosition(windowRow),
    }))
    .filter(
      ({ position }) =>
        start === null || compareCaptureQueryPositions(position, start) >= 0,
    )
    .toSorted((left, right) =>
      compareCaptureQueryPositions(left.position, right.position),
    )
    .map(({ windowRow }) => windowRow);
}
