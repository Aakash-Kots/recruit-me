import {
  CaptureEvidenceKeyKind,
  CaptureWindowRowKind,
} from "@/lib/enums/capture-query";
import { toCaptureKey } from "@/lib/helpers/capture-query/capture-evidence-key";
import type { CaptureKeyedWindowRow } from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The evidence key one capture window row is cited by: `E:`, `D:`, `C:<sha>`, `R:` or `O:`. */
export function toCaptureWindowRowKey(
  windowRow: CaptureKeyedWindowRow,
): string {
  switch (windowRow.kind) {
    case CaptureWindowRowKind.Turn:
    case CaptureWindowRowKind.Span:
    case CaptureWindowRowKind.HumanAction:
      return toCaptureKey({
        kind: CaptureEvidenceKeyKind.Event,
        id: windowRow.row.id,
      });
    case CaptureWindowRowKind.CodeChange:
      return toCaptureKey({
        kind: CaptureEvidenceKeyKind.Change,
        id: windowRow.row.id,
      });
    case CaptureWindowRowKind.Commit:
      return `C:${windowRow.row.sha}`;
    case CaptureWindowRowKind.MediaCoverage:
      return toCaptureKey({
        kind: CaptureEvidenceKeyKind.Media,
        id: windowRow.row.id,
      });
    case CaptureWindowRowKind.ObservationStep:
    case CaptureWindowRowKind.ObservationUnhookedAgent:
    case CaptureWindowRowKind.ObservationSaidAloud:
      return toCaptureKey({
        kind: CaptureEvidenceKeyKind.Observation,
        id: windowRow.row.id,
      });
  }
}
