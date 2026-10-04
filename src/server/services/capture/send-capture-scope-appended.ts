import { INNGEST_EVENT_CAPTURE_SCOPE_APPENDED } from "@/lib/constants/inngest-events";
import { inngest } from "@/server/inngest";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SendCaptureScopeAppendedInput = {
  scopeId: string;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// No send id: the projection's debounce collapses a burst, and a deduplicated
// send could swallow the one that carries the latest write. Runs after the write
// commits and must never fail it; the next write, or a replay, re-projects.
/** Enqueue a capture scope's projection after something it reads has changed. */
export async function sendCaptureScopeAppended({
  scopeId,
}: SendCaptureScopeAppendedInput): Promise<void> {
  try {
    await inngest.send({
      name: INNGEST_EVENT_CAPTURE_SCOPE_APPENDED,
      data: { scopeId },
    });
  } catch (error) {
    console.error("Failed to enqueue capture scope projection", {
      scopeId,
      error,
    });
  }
}
