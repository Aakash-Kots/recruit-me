import type { CaptureAnnotationRequestedEvent } from "@/lib/schemas";
import { failAnnotationRun } from "@/server/services/capture-annotations/fail-annotation-run";
import { toInngestError } from "../session-record/to-inngest-error";

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Mark a labelling run failed, so the next request reopens it. */
export async function executeFailAnnotationRunActivity(
  input: CaptureAnnotationRequestedEvent,
): Promise<void> {
  try {
    await failAnnotationRun(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
