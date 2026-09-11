import { WORKBENCH_SANDBOX_CREATE_TIMEOUT_MS } from "@/lib/constants/workbench";
import { OpenWorkbenchPlan, WorkbenchSandboxStatus } from "@/lib/enums/workbench";
import type { LiveSandboxView } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveOpenWorkbenchPlanInput = {
  liveSandbox: LiveSandboxView | null;
  now: Date;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A `creating` row with no provider id that outlived the create timeout is an
// opener that died mid-create; a fresh one is an opener still on the phone.
/** Decide what opening a workbench must do given the assessment's live sandbox row. */
export function resolveOpenWorkbenchPlan({
  liveSandbox,
  now,
}: ResolveOpenWorkbenchPlanInput): OpenWorkbenchPlan {
  if (liveSandbox === null) return OpenWorkbenchPlan.Create;

  switch (liveSandbox.status) {
    case WorkbenchSandboxStatus.Creating: {
      const ageMs = now.getTime() - liveSandbox.createdAt.getTime();
      const isStale =
        liveSandbox.providerSandboxId === null &&
        ageMs > WORKBENCH_SANDBOX_CREATE_TIMEOUT_MS;
      return isStale ? OpenWorkbenchPlan.RecreateStale : OpenWorkbenchPlan.Report;
    }
    case WorkbenchSandboxStatus.Paused:
      return OpenWorkbenchPlan.Resume;
    case WorkbenchSandboxStatus.Running:
      return OpenWorkbenchPlan.Verify;
    case WorkbenchSandboxStatus.Terminated:
    case WorkbenchSandboxStatus.Failed:
      return OpenWorkbenchPlan.Create;
  }
}
