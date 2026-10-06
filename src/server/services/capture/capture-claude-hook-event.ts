import { AssessmentActivitySignalSource } from "@/lib/enums/assessment-activity";
import { CaptureScopeKind, CaptureSource } from "@/lib/enums/capture";
import type { AgentProviderKind } from "@/lib/enums/workbench";
import { toHookCaptureEvent } from "@/lib/helpers/capture/to-hook-capture-event";
import type { ClaudeHookEvent } from "@/lib/schemas";
import type { AuthenticatedHarness } from "@/lib/types/harness";
import { publishAssessmentActivitySignal } from "@/server/assessment-activity-bus";
import { appendCaptureEvents } from "@/server/services/capture/append-capture-events";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CaptureClaudeHookEventInput = {
  harness: Pick<
    AuthenticatedHarness,
    "assessmentId" | "scopeId" | "disclosureVersion"
  >;
  event: ClaudeHookEvent;
  /** The agent the hook's User-Agent names. */
  provider: AgentProviderKind;
  receivedAt: Date;
  /** Whether the route refused the hook rather than letting the agent act on it. */
  blocked: boolean;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// One stream per agent session, so each session's hooks read back in order.
/** Append one Claude Code hook delivery to its session's raw capture stream. */
export async function captureClaudeHookEvent({
  harness,
  event,
  provider,
  receivedAt,
  blocked,
}: CaptureClaudeHookEventInput): Promise<void> {
  const captured = await toHookCaptureEvent({
    event,
    disclosureVersion: harness.disclosureVersion,
    receivedAt,
    blocked,
  });
  if (!captured) return;

  const appendedCount = await appendCaptureEvents({
    scopeId: harness.scopeId,
    scopeKind: CaptureScopeKind.Assessment,
    source: CaptureSource.AgentHooks,
    provider,
    sourceKey: event.session_id,
    disclosureVersion: harness.disclosureVersion,
    events: [captured],
  });

  // Not awaited: the hook route holds the candidate's Claude turn open until it
  // answers, and the publish never rejects.
  if (!blocked && appendedCount > 0) {
    void publishAssessmentActivitySignal({
      assessmentId: harness.assessmentId,
      source: AssessmentActivitySignalSource.Harness,
    });
  }
}
