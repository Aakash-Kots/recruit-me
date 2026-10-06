import { CAPTURE_WINDOW_ROW_KIND_ORDER } from "@/lib/constants/capture";
import { CaptureWindowRowKind } from "@/lib/enums/capture-query";
import { toCaptureKey } from "@/lib/helpers/capture-query/capture-evidence-key";
import { listCaptureWindowRows } from "@/lib/helpers/capture-query/list-capture-window-rows";
import { toCaptureWindowRowKey } from "@/lib/helpers/capture-query/to-capture-window-row-key";
import type {
  CaptureEvidenceRef,
  CaptureResolvableWindowRow,
  CaptureView,
} from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindCaptureKeyRowsInput = {
  view: CaptureView;
  refs: readonly CaptureEvidenceRef[];
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Turns, spans and human actions share `E:`; ids are unique, but a tie still
// resolves the same way every time: turn, then span, then human action.
/** The window row each evidence ref names, by its key; a ref with no row is absent. */
export function findCaptureKeyRows({
  view,
  refs,
}: FindCaptureKeyRowsInput): ReadonlyMap<string, CaptureResolvableWindowRow> {
  const wanted = new Set(refs.map(toCaptureKey));
  const matches = listCaptureWindowRows({
    view,
    include: { observations: true },
  })
    .filter(
      (windowRow): windowRow is CaptureResolvableWindowRow =>
        windowRow.kind !== CaptureWindowRowKind.NotWatched &&
        windowRow.kind !== CaptureWindowRowKind.Commit &&
        wanted.has(toCaptureWindowRowKey(windowRow)),
    )
    // Highest rank first, so the map keeps the lowest-ranked row per key.
    .toSorted(
      (left, right) =>
        CAPTURE_WINDOW_ROW_KIND_ORDER[right.kind] -
        CAPTURE_WINDOW_ROW_KIND_ORDER[left.kind],
    );
  return new Map(
    matches.map((windowRow) => [toCaptureWindowRowKey(windowRow), windowRow]),
  );
}
