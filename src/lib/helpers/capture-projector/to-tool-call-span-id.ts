import { CAPTURE_AGENT_SPAN_NAMESPACE } from "@/lib/constants/capture";
import { toCaptureRowId } from "@/lib/helpers/capture/to-capture-ids";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToToolCallSpanIdInput = {
  streamId: string;
  toolUseId: string | null;
  /** The hook that reported the call, which keys it when it has no tool-use id. */
  eventId: string;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Keyed by tool-use id, so the PreToolUse and the Post of one call open the same
// span, and a sub-agent's link to its launch derives that id without the span.
/** The deterministic id of the tool call span one tool hook reports. */
export function toToolCallSpanId({
  streamId,
  toolUseId,
  eventId,
}: ToToolCallSpanIdInput): Promise<string> {
  return toCaptureRowId({
    namespace: CAPTURE_AGENT_SPAN_NAMESPACE,
    parts: toolUseId === null ? [eventId] : [streamId, toolUseId],
  });
}
