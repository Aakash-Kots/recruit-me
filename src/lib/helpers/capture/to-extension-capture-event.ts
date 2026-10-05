import { CAPTURE_EXTENSION_PAYLOAD_VERSION } from "@/lib/constants/capture";
import { WORKBENCH_TERMINAL_COMMAND_MAX_CHARS } from "@/lib/constants/workbench";
import { AssessmentSessionEventKind } from "@/lib/enums/workbench";
import { correctEventOccurredAt } from "@/lib/helpers/capture/correct-event-occurred-at";
import { toCappedText } from "@/lib/helpers/harness/to-capped-text";
import type {
  ExtensionCapturePayload,
  HarnessExtensionEvent,
} from "@/lib/schemas";
import type { CaptureEventInput } from "@/lib/types/capture";
import { CaptureEventKind } from "@/lib/enums/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToExtensionCaptureEventInput = {
  event: HarnessExtensionEvent;
  /** When the extension sent the batch, on its own clock. */
  sentAt: Date;
  receivedAt: Date;
  /** The floor for an event's corrected time. */
  scopeStartedAt: Date;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The extension's worktree id is dropped: a scope has one checkout.
function toExtensionCapturePayload(
  event: HarnessExtensionEvent,
): ExtensionCapturePayload {
  switch (event.kind) {
    case AssessmentSessionEventKind.FileSaved:
      return { kind: CaptureEventKind.EditorFileSaved, ...event.payload };
    case AssessmentSessionEventKind.TerminalCommandExecuted:
      return {
        kind: CaptureEventKind.EditorTerminalCommand,
        ...event.payload,
        command: toCappedText({
          value: event.payload.command,
          maxChars: WORKBENCH_TERMINAL_COMMAND_MAX_CHARS,
        }),
      };
    case AssessmentSessionEventKind.IdleStarted:
      return { kind: CaptureEventKind.EditorIdleStarted, ...event.payload };
    case AssessmentSessionEventKind.IdleEnded:
      return { kind: CaptureEventKind.EditorIdleEnded, ...event.payload };
    case AssessmentSessionEventKind.DiffFileViewed:
      return { kind: CaptureEventKind.EditorDiffFileViewed, ...event.payload };
    case AssessmentSessionEventKind.DiffPanelDwell:
      return { kind: CaptureEventKind.EditorDiffPanelDwell, ...event.payload };
  }
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The client event id is the seq, so a batch the extension re-sends after a lost
// answer lands on the same events and appends nothing.
/** Turn one editor extension event into a raw capture event on the scope's extension stream. */
export function toExtensionCaptureEvent({
  event,
  sentAt,
  receivedAt,
  scopeStartedAt,
}: ToExtensionCaptureEventInput): CaptureEventInput {
  const payload = toExtensionCapturePayload(event);
  const emitterOccurredAt = new Date(event.occurredAt);
  return {
    seq: event.clientEventId,
    kind: payload.kind,
    payloadVersion: CAPTURE_EXTENSION_PAYLOAD_VERSION,
    payload,
    bodies: {},
    emitterOccurredAt,
    sentAt,
    receivedAt,
    occurredAt: correctEventOccurredAt({
      occurredAt: emitterOccurredAt,
      sentAt,
      receivedAt,
      acceptedAt: scopeStartedAt,
    }),
  };
}
