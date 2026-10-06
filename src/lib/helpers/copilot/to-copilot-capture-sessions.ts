import { CaptureEvidenceKeyKind } from "@/lib/enums/capture-query";
import { toCaptureKey } from "@/lib/helpers/capture-query/capture-evidence-key";
import { toParentTurnKey } from "@/lib/helpers/capture-query/to-parent-turn-key";
import type { CaptureView } from "@/lib/types/capture-query";
import type { CopilotCaptureSession } from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** A session record's agent sessions and sub-agents, keyed, with the turn that launched each sub-agent. */
export function toCopilotCaptureSessions(
  view: CaptureView,
): CopilotCaptureSession[] {
  const spanById = new Map(view.rows.spans.map((span) => [span.id, span]));
  const turnsBySession = Map.groupBy(
    view.rows.turns,
    ({ sessionId }) => sessionId,
  );
  return view.rows.sessions.map((session) => ({
    key: toCaptureKey({
      kind: CaptureEvidenceKeyKind.Session,
      id: session.id,
    }),
    provider: session.provider,
    subagentType: session.subagentType,
    parentTurnKey: toParentTurnKey({ session, spanById }),
    turnCount: turnsBySession.get(session.id)?.length ?? 0,
    model: session.model,
    inputTokens: session.inputTokens,
    outputTokens: session.outputTokens,
    cacheReadTokens: session.cacheReadTokens,
    startedAt: session.startedAt.toISOString(),
    endedAt: session.endedAt?.toISOString() ?? null,
  }));
}
