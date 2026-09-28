import { terminateEndedSandboxes } from "@/server/services/workbench/terminate-ended-sandboxes";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Kill every sandbox left live behind an assessment or follow-up that has ended. */
export async function executeTerminateEndedSandboxesActivity(): Promise<number> {
  try {
    const { terminatedCount } = await terminateEndedSandboxes({
      now: new Date(),
    });
    return terminatedCount;
  } catch (error) {
    throw toInngestError(error);
  }
}
