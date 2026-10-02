import { AssessmentStatus } from "@/lib/enums/assessments";
import { ClaudeHookEventName, HarnessTokenPurpose } from "@/lib/enums/harness";
import type { ShouldGateUnrecordedPromptInput } from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Only the committed settings file's http hooks can refuse a prompt; the
// one-liner's async curl reply is never read, so gating it would only lose the
// prompt from telemetry.
/** Whether a Claude hook is a prompt that may only go through while the attempt is recording. */
export function shouldGateUnrecordedPrompt({
  hookEventName,
  purpose,
  isScreenRecorded,
  status,
}: ShouldGateUnrecordedPromptInput): boolean {
  return (
    hookEventName === ClaudeHookEventName.UserPromptSubmit &&
    purpose === HarnessTokenPurpose.Repo &&
    isScreenRecorded &&
    status === AssessmentStatus.InProgress
  );
}
