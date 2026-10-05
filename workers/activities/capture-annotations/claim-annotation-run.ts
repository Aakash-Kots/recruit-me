import type { CaptureAnnotationRequestedEvent } from "@/lib/schemas";
import type { CaptureAnnotationRunClaim } from "@/lib/types/capture-annotations";
import { claimAnnotationRun } from "@/server/services/capture-annotations/claim-annotation-run";
import { toInngestError } from "../session-record/to-inngest-error";

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Claim the labelling run of one kind over a session record, or find the completed one. */
export async function executeClaimAnnotationRunActivity(
  input: CaptureAnnotationRequestedEvent,
): Promise<CaptureAnnotationRunClaim> {
  try {
    return await claimAnnotationRun(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
