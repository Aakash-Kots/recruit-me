import { CAPTURE_WINDOW_ROW_KIND_ORDER } from "@/lib/constants/capture";
import {
  CaptureEvidenceKeyKind,
  CaptureWindowRowKind,
} from "@/lib/enums/capture-query";
import { toCaptureKey } from "@/lib/helpers/capture-query/capture-evidence-key";
import {
  compareCaptureQueryPositions,
  parseCaptureQueryCursor,
  toCaptureQueryCursor,
} from "@/lib/helpers/capture-query/capture-query-cursor";
import { matchesCapturePath } from "@/lib/helpers/capture-query/matches-capture-path";
import type { CaptureChangePage, CaptureView } from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListChangesInput = {
  view: CaptureView;
  /** A file or directory; null lists every change. */
  path: string | null;
  /** The position of the first change to return; null starts at the oldest. */
  cursor: string | null;
  /** Already clamped by the caller. */
  limit: number;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A change with neither time sorts last, as the freeze sorts it.
/** A view's code changes under a path, oldest first, from a cursor on. */
export function listChanges({
  view,
  path,
  cursor,
  limit,
}: ListChangesInput): CaptureChangePage {
  const promptByTurnId = new Map(
    view.rows.turns.map(({ id, promptSha256 }) => [id, promptSha256]),
  );
  const matches = view.rows.codeChanges
    .filter(
      (change) =>
        path === null || matchesCapturePath({ path: change.path, query: path }),
    )
    .map((change) => ({
      change,
      position: {
        atMs:
          (change.proposedAt ?? change.resolvedAt)?.getTime() ??
          Number.MAX_SAFE_INTEGER,
        rank: CAPTURE_WINDOW_ROW_KIND_ORDER[CaptureWindowRowKind.CodeChange],
        id: change.id,
      },
    }))
    .toSorted((left, right) =>
      compareCaptureQueryPositions(left.position, right.position),
    );

  const start = cursor === null ? null : parseCaptureQueryCursor(cursor);
  const remaining =
    start === null
      ? matches
      : matches.filter(
          ({ position }) => compareCaptureQueryPositions(position, start) >= 0,
        );
  const nextMatch = remaining[limit];

  return {
    items: remaining.slice(0, limit).map(({ change, position }) => ({
      key: toCaptureKey({ kind: CaptureEvidenceKeyKind.Change, id: change.id }),
      path: change.path,
      origin: change.origin,
      attributionBasis: change.attributionBasis,
      status: change.status,
      linesAdded: change.linesAdded,
      linesRemoved: change.linesRemoved,
      keptLines: change.keptLines,
      rewrittenLines: change.rewrittenLines,
      revertedLines: change.revertedLines,
      proposedAt: change.proposedAt,
      resolvedAt: change.resolvedAt,
      turnKey:
        change.turnId === null
          ? null
          : toCaptureKey({
              kind: CaptureEvidenceKeyKind.Event,
              id: change.turnId,
            }),
      promptSha256:
        change.turnId === null
          ? null
          : (promptByTurnId.get(change.turnId) ?? null),
      cursor: toCaptureQueryCursor(position),
    })),
    nextCursor:
      nextMatch === undefined ? null : toCaptureQueryCursor(nextMatch.position),
    totalCount: matches.length,
  };
}
