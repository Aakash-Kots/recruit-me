import type { CaptureProjectionCounts } from "@/lib/types/capture";
import { projectCaptureScope } from "@/server/services/capture/project-capture-scope";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ProjectCaptureScopeActivityInput = {
  scopeId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// Counts only: the rows stay in Postgres, never in step history. Every failure
// is a database or storage call a retry can fix, so nothing is made permanent.
/** Rebuild one capture scope's L1 rows and live metrics from its raw events. */
export async function executeProjectCaptureScopeActivity({
  scopeId,
}: ProjectCaptureScopeActivityInput): Promise<CaptureProjectionCounts> {
  return projectCaptureScope({ scopeId });
}
