import { AgentSpanKind } from "@/lib/enums/capture";
import { CaptureWindowRowKind } from "@/lib/enums/capture-query";
import type {
  CaptureRenderInclude,
  CaptureWindowRow,
} from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListCaptureWindowBodyHashesInput = {
  rows: readonly CaptureWindowRow[];
  include: CaptureRenderInclude;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Exactly the bodies `renderCaptureRows` previews, so a window loads nothing it won't show.
/** The body hashes a set of capture window rows renders, each once. */
export function listCaptureWindowBodyHashes({
  rows,
  include,
}: ListCaptureWindowBodyHashesInput): string[] {
  const hashes = rows.flatMap((windowRow): (string | null)[] => {
    switch (windowRow.kind) {
      case CaptureWindowRowKind.Turn:
        return [
          windowRow.row.promptSha256,
          windowRow.row.planSha256,
          windowRow.row.finalReplySha256,
        ];
      case CaptureWindowRowKind.Span:
        return windowRow.row.detail.kind === AgentSpanKind.AssistantMessage
          ? [windowRow.row.detail.textSha256]
          : [];
      case CaptureWindowRowKind.CodeChange:
        return include.patches ? [windowRow.row.patchSha256] : [];
      default:
        return [];
    }
  });
  return [...new Set(hashes.filter((hash): hash is string => hash !== null))];
}
