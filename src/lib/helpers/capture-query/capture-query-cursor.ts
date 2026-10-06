import { CAPTURE_WINDOW_ROW_KIND_ORDER } from "@/lib/constants/capture";
import { CaptureQueryCursorInvalidError } from "@/lib/errors/capture";
import type {
  CaptureQueryPosition,
  CaptureWindowRow,
} from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CURSOR_PATTERN = /^(-?\d+)\.(\d+)\.(.+)$/;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A cursor names a sort position, not a row, so it still places correctly when a
// rebuilt record adds or drops rows around it.
/** One sort position as a capture query cursor: `<atMs>.<rank>.<id>`. */
export function toCaptureQueryCursor({
  atMs,
  rank,
  id,
}: CaptureQueryPosition): string {
  return `${atMs}.${rank}.${id}`;
}

/** The sort position a capture query cursor names; throws on one this API didn't write. */
export function parseCaptureQueryCursor(cursor: string): CaptureQueryPosition {
  const match = CURSOR_PATTERN.exec(cursor);
  const [, atMs, rank, id] = match ?? [];
  if (atMs === undefined || rank === undefined || id === undefined) {
    throw new CaptureQueryCursorInvalidError();
  }
  return { atMs: Number(atMs), rank: Number(rank), id };
}

/** Earlier time first, then lower rank, then id. */
export function compareCaptureQueryPositions(
  left: CaptureQueryPosition,
  right: CaptureQueryPosition,
): number {
  return (
    left.atMs - right.atMs ||
    left.rank - right.rank ||
    (left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
  );
}

/** Where one capture window row sorts. */
export function toCaptureWindowRowPosition(
  windowRow: CaptureWindowRow,
): CaptureQueryPosition {
  return {
    atMs: windowRow.startedAt.getTime(),
    rank: CAPTURE_WINDOW_ROW_KIND_ORDER[windowRow.kind],
    id: windowRow.row.id,
  };
}
