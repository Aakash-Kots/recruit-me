import { pauseIdleSandboxes } from "@/server/services/workbench/pause-idle-sandboxes";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// Returns a count rather than the rows: a step's return value is serialized into
// the run's history, and sandbox ids do not belong there.
/** Pause every sandbox whose candidate has gone idle. */
export async function executePauseIdleSandboxesActivity(): Promise<number> {
  try {
    const { pausedCount } = await pauseIdleSandboxes({ now: new Date() });
    return pausedCount;
  } catch (error) {
    throw toInngestError(error);
  }
}
