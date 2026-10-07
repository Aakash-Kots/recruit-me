import { TOOL_ARGUMENT_ERROR_PREFIXES } from "@/lib/constants/ai";
import { CopilotMessageStatus, CopilotStepFailure } from "@/lib/enums/copilot";
import type { CopilotToolMessageView } from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Helpers — export */
// /////////////////////////////////////////////

// A call the turn died before answering reads like any other failure: the recruiter
// only needs to know the copilot couldn't look at that record.
/** Whether a tool call failed, and whether the recruiter should see that it did. */
export function toCopilotStepFailure(
  step: CopilotToolMessageView,
): CopilotStepFailure {
  if (step.isError) {
    const result = step.result ?? "";
    return TOOL_ARGUMENT_ERROR_PREFIXES.some((prefix) =>
      result.startsWith(prefix),
    )
      ? CopilotStepFailure.SelfCorrected
      : CopilotStepFailure.Domain;
  }
  return step.status === CopilotMessageStatus.Failed && step.result === null
    ? CopilotStepFailure.Domain
    : CopilotStepFailure.None;
}
