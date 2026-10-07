import { COPILOT_TOOL_LIVE_LABELS } from "@/lib/constants/copilot";
import { CopilotMessageStatus } from "@/lib/enums/copilot";
import type {
  CopilotTextMessageView,
  CopilotToolMessageView,
} from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToCopilotLiveStatusInput = {
  steps: CopilotToolMessageView[];
  segments: CopilotTextMessageView[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const THINKING_LABEL = "Thinking…";

// /////////////////////////////////////////////
/* Helpers — export */
// /////////////////////////////////////////////

// Called only for a live turn. Between rounds every row is settled though the turn
// is not done, so anything that isn't a call or revealing prose is the model thinking.
/** What a live turn's status line says it is doing now, or null once prose is streaming. */
export function toCopilotLiveStatus({
  steps,
  segments,
}: ToCopilotLiveStatusInput): string | null {
  const runningStep = steps.findLast(
    (step) => step.status === CopilotMessageStatus.Streaming,
  );
  if (runningStep !== undefined)
    return COPILOT_TOOL_LIVE_LABELS[runningStep.name];
  const newestSegment = segments.at(-1);
  const isWriting =
    newestSegment !== undefined &&
    newestSegment.status === CopilotMessageStatus.Streaming &&
    newestSegment.text !== "";
  return isWriting ? null : THINKING_LABEL;
}
