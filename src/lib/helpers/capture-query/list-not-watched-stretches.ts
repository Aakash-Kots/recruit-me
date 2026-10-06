import { CAPTURE_QUERY_NOT_WATCHED_MIN_MS } from "@/lib/constants/capture";
import { RecordingObservationItem } from "@/lib/enums/capture";
import { CaptureNotWatchedReason } from "@/lib/enums/capture-query";
import { RecordingObservationWindowOutcome } from "@/lib/enums/recording-observations";
import type {
  CaptureNotWatchedStretch,
  CaptureObservationItem,
  CaptureObservationWindow,
  CaptureTimeRange,
} from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListNotWatchedStretchesInput = {
  range: CaptureTimeRange;
  items: readonly CaptureObservationItem[];
  /** Whether the view has a `recording_observation` run, even one that labelled nothing. */
  hasRun: boolean;
};

type StretchPiece = {
  reason: CaptureNotWatchedReason;
  fromMs: number;
  toMs: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// An observed window wins over any other that overlaps it, since the stretch was
// seen; an unreadable one says more than a failed one.
/** Why a piece of the range covered by these windows wasn't watched, or null when it was. */
function toPieceReason(
  windows: readonly CaptureObservationWindow[],
): CaptureNotWatchedReason | null {
  const outcomes = new Set(windows.map(({ outcome }) => outcome));
  if (outcomes.has(RecordingObservationWindowOutcome.Observed)) return null;
  if (outcomes.has(RecordingObservationWindowOutcome.Unreadable)) {
    return CaptureNotWatchedReason.WindowUnreadable;
  }
  if (outcomes.has(RecordingObservationWindowOutcome.Failed)) {
    return CaptureNotWatchedReason.WindowFailed;
  }
  return CaptureNotWatchedReason.NotCovered;
}

/** A stretch row for one merged piece of the range. */
function toStretch({
  reason,
  fromMs,
  toMs,
}: StretchPiece): CaptureNotWatchedStretch {
  return {
    id: `not-watched-${fromMs}`,
    reason,
    startedAt: new Date(fromMs),
    endedAt: new Date(toMs),
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Without a run the whole range is one stretch, however short, so a reader learns
// the recording hasn't been watched at all.
/** The stretches of a range no observed recording window covers, each with why. */
export function listNotWatchedStretches({
  range,
  items,
  hasRun,
}: ListNotWatchedStretchesInput): CaptureNotWatchedStretch[] {
  const rangeFromMs = range.from.getTime();
  const rangeToMs = range.to.getTime();
  if (!hasRun) {
    return [
      toStretch({
        reason: CaptureNotWatchedReason.NoObservationRun,
        fromMs: rangeFromMs,
        toMs: rangeToMs,
      }),
    ];
  }

  const windows = items.filter(
    (item): item is CaptureObservationWindow =>
      item.item === RecordingObservationItem.Window,
  );
  const boundaries = [
    ...new Set([
      rangeFromMs,
      rangeToMs,
      ...windows
        .flatMap(({ rangeStart, rangeEnd }) => [
          rangeStart.getTime(),
          rangeEnd.getTime(),
        ])
        .filter((ms) => ms > rangeFromMs && ms < rangeToMs),
    ]),
  ].toSorted((left, right) => left - right);

  const pieces = boundaries.slice(1).flatMap((toMs, index): StretchPiece[] => {
    const fromMs = boundaries[index] ?? toMs;
    const reason = toPieceReason(
      windows.filter(
        ({ rangeStart, rangeEnd }) =>
          rangeStart.getTime() <= fromMs && rangeEnd.getTime() >= toMs,
      ),
    );
    return reason === null ? [] : [{ reason, fromMs, toMs }];
  });

  const merged = pieces.reduce<StretchPiece[]>((stretches, piece) => {
    const last = stretches.at(-1);
    return last !== undefined &&
      last.reason === piece.reason &&
      last.toMs === piece.fromMs
      ? [...stretches.slice(0, -1), { ...last, toMs: piece.toMs }]
      : [...stretches, piece];
  }, []);

  return merged
    .filter(
      ({ fromMs, toMs }) => toMs - fromMs >= CAPTURE_QUERY_NOT_WATCHED_MIN_MS,
    )
    .map(toStretch);
}
