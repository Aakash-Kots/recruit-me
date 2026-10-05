import { CaptureWindowRowKind } from "@/lib/enums/capture-query";
import { toCaptureEvidenceKey } from "@/lib/helpers/capture/to-capture-evidence-key";
import type { CaptureWindowRow } from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The evidence key one capture window row is cited by: `E:`, `D:`, `C:<sha>` or `R:`. */
export function toCaptureWindowRowKey(windowRow: CaptureWindowRow): string {
  switch (windowRow.kind) {
    case CaptureWindowRowKind.Turn:
    case CaptureWindowRowKind.Span:
    case CaptureWindowRowKind.HumanAction:
      return toCaptureEvidenceKey(windowRow.row.id);
    case CaptureWindowRowKind.CodeChange:
      return `D:${windowRow.row.id}`;
    case CaptureWindowRowKind.Commit:
      return `C:${windowRow.row.sha}`;
    case CaptureWindowRowKind.MediaCoverage:
      return `R:${windowRow.row.id}`;
  }
}
