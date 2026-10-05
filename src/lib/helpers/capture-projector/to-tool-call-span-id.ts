import { CAPTURE_AGENT_SPAN_NAMESPACE } from "@/lib/constants/capture";
import { toCaptureRowId } from "@/lib/helpers/capture/to-capture-ids";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// A call with a tool-use id is keyed by it alone; one without falls back to the
// hook that reported it.
type ToToolCallSpanIdInput =
  | { streamId: string; toolUseId: string }
  | { streamId: string; toolUseId: null; eventId: string };

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Keyed by tool-use id, so the PreToolUse and the Post of one call open the same
// span, and a sub-agent's link to its launch derives that id without the span.
/** The deterministic id of the tool call span one tool hook reports. */
export function toToolCallSpanId(
  input: ToToolCallSpanIdInput,
): Promise<string> {
  return toCaptureRowId({
    namespace: CAPTURE_AGENT_SPAN_NAMESPACE,
    parts:
      input.toolUseId === null
        ? [input.eventId]
        : [input.streamId, input.toolUseId],
  });
}
