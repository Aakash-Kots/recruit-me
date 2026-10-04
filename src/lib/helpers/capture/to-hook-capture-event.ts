import {
  CAPTURE_BLOCKED_SEQ_SUFFIX,
  CAPTURE_HOOK_PAYLOAD_VERSION,
} from "@/lib/constants/capture";
import type { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import { CaptureEventKind } from "@/lib/enums/capture";
import { ClaudeHookEventName } from "@/lib/enums/harness";
import { toHookCapturePayload } from "@/lib/helpers/capture/to-hook-capture-payload";
import { shouldIngestClaudeHookEvent } from "@/lib/helpers/harness/should-ingest-claude-hook-event";
import { toClaudeHookDiscriminator } from "@/lib/helpers/harness/to-claude-hook-discriminator";
import { toHarnessClientEventId } from "@/lib/helpers/harness/to-harness-client-event-id";
import type { ClaudeHookEvent } from "@/lib/schemas";
import type { CaptureEventInput } from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToHookCaptureEventInput = {
  event: ClaudeHookEvent;
  /** The disclosure the candidate accepted. */
  disclosureVersion: AssessmentDisclosureVersion;
  receivedAt: Date;
  /** Whether the route refused the hook. */
  blocked: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const HOOK_EVENT_KINDS: Record<ClaudeHookEventName, CaptureEventKind> = {
  [ClaudeHookEventName.SessionStart]: CaptureEventKind.HookSessionStart,
  [ClaudeHookEventName.UserPromptSubmit]: CaptureEventKind.HookUserPromptSubmit,
  [ClaudeHookEventName.UserPromptExpansion]:
    CaptureEventKind.HookUserPromptExpansion,
  [ClaudeHookEventName.PreToolUse]: CaptureEventKind.HookPreToolUse,
  [ClaudeHookEventName.PostToolUse]: CaptureEventKind.HookPostToolUse,
  [ClaudeHookEventName.PostToolUseFailure]:
    CaptureEventKind.HookPostToolUseFailure,
  [ClaudeHookEventName.PostToolBatch]: CaptureEventKind.HookPostToolBatch,
  [ClaudeHookEventName.PermissionRequest]:
    CaptureEventKind.HookPermissionRequest,
  [ClaudeHookEventName.PermissionDenied]: CaptureEventKind.HookPermissionDenied,
  [ClaudeHookEventName.Stop]: CaptureEventKind.HookStop,
  [ClaudeHookEventName.StopFailure]: CaptureEventKind.HookStopFailure,
  [ClaudeHookEventName.SubagentStart]: CaptureEventKind.HookSubagentStart,
  [ClaudeHookEventName.SubagentStop]: CaptureEventKind.HookSubagentStop,
  [ClaudeHookEventName.PreCompact]: CaptureEventKind.HookPreCompact,
  [ClaudeHookEventName.PostCompact]: CaptureEventKind.HookPostCompact,
  [ClaudeHookEventName.Notification]: CaptureEventKind.HookNotification,
  [ClaudeHookEventName.InstructionsLoaded]:
    CaptureEventKind.HookInstructionsLoaded,
  [ClaudeHookEventName.ConfigChange]: CaptureEventKind.HookConfigChange,
  [ClaudeHookEventName.PostModelSwitch]: CaptureEventKind.HookPostModelSwitch,
  [ClaudeHookEventName.CwdChanged]: CaptureEventKind.HookCwdChanged,
  [ClaudeHookEventName.TaskCreated]: CaptureEventKind.HookTaskCreated,
  [ClaudeHookEventName.TaskCompleted]: CaptureEventKind.HookTaskCompleted,
  [ClaudeHookEventName.SessionEnd]: CaptureEventKind.HookSessionEnd,
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A blocked delivery gets its own seq, so the same prompt sent again and allowed
// is not swallowed as a redelivery of the refused one.
/** Turn one Claude hook into a raw capture event, or null when the disclosure does not cover it. */
export async function toHookCaptureEvent({
  event,
  disclosureVersion,
  receivedAt,
  blocked,
}: ToHookCaptureEventInput): Promise<CaptureEventInput | null> {
  if (!shouldIngestClaudeHookEvent({ event, disclosureVersion })) return null;
  const seq = await toHarnessClientEventId({
    sessionId: event.session_id,
    hookEventName: event.hook_event_name,
    discriminator: toClaudeHookDiscriminator(event),
  });
  const { payload, bodies } = toHookCapturePayload({
    event,
    disclosureVersion,
    blocked,
  });
  return {
    seq: blocked ? `${seq}${CAPTURE_BLOCKED_SEQ_SUFFIX}` : seq,
    kind: HOOK_EVENT_KINDS[event.hook_event_name],
    payloadVersion: CAPTURE_HOOK_PAYLOAD_VERSION,
    payload,
    bodies,
    emitterOccurredAt: null,
    sentAt: null,
    receivedAt,
    occurredAt: receivedAt,
  };
}
