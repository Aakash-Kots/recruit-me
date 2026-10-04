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

// No send id: a deduplicated send could swallow the one carrying the latest write.
// Never fails the caller's committed write; the next write, or a replay, re-projects.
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
