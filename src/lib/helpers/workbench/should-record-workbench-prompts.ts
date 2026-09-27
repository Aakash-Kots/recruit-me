import { AssessmentSessionEventKind } from "@/lib/enums/workbench";
import type { ShouldRecordWorkbenchPromptsInput } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Every prompt insert shares a transaction with the prompt write, so one that
// inserted no prompt can leave no prompt without its row.
/** Whether a telemetry write could have landed a prompt that needs its 09b prompt row. */
export function shouldRecordWorkbenchPrompts({
  acceptedCount,
  events,
}: ShouldRecordWorkbenchPromptsInput): boolean {
  return (
    acceptedCount > 0 &&
    events.some((event) => event.kind === AssessmentSessionEventKind.PromptSubmitted)
  );
}
