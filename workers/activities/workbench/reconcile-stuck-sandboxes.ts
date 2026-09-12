import { reconcileStuckSandboxes } from "@/server/services/workbench/reconcile-stuck-sandboxes";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReconcileStuckSandboxesActivityResult = {
  failedCount: number;
  reconciledCount: number;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// Returns counts rather than the rows: a step's return value is serialized into
// the run's history, and sandbox ids do not belong there.
/** Fail sandboxes stuck provisioning and retire ones the provider already dropped. */
export async function executeReconcileStuckSandboxesActivity(): Promise<ReconcileStuckSandboxesActivityResult> {
  try {
    return await reconcileStuckSandboxes({ now: new Date() });
  } catch (error) {
    throw toInngestError(error);
  }
}
