import { COPILOT_PERMANENT_FAILURE_CODES } from "@/lib/constants/copilot";
import { CopilotAccessFailure } from "@/lib/enums/copilot";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Unknown codes count as transient: a network blip or a 500 is worth a bounded
// retry, and the attempt cap stops an unexpected permanent failure from looping.
/** Whether a failed mint or connect, by its error code, is worth retrying. */
export function classifyCopilotAccessFailure(
  code: string,
): CopilotAccessFailure {
  return COPILOT_PERMANENT_FAILURE_CODES.has(code)
    ? CopilotAccessFailure.Permanent
    : CopilotAccessFailure.Transient;
}
