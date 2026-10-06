import { CaptureEvidenceKeyKind } from "@/lib/enums/capture-query";
import { toCaptureKey } from "@/lib/helpers/capture-query/capture-evidence-key";
import type { AgentSessionRow, AgentSpanRow } from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToParentTurnKeyInput = {
  session: AgentSessionRow;
  spanById: ReadonlyMap<string, AgentSpanRow>;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The `E:` key of the turn whose span launched a sub-agent's session, or null for a top-level one. */
export function toParentTurnKey({
  session,
  spanById,
}: ToParentTurnKeyInput): string | null {
  const parentTurnId =
    session.parentSpanId === null
      ? null
      : (spanById.get(session.parentSpanId)?.turnId ?? null);
  return parentTurnId === null
    ? null
    : toCaptureKey({ kind: CaptureEvidenceKeyKind.Event, id: parentTurnId });
}
