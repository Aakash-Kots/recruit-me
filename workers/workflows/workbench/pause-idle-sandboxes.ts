import {
  WORKBENCH_PAUSE_IDLE_CRON,
  WORKBENCH_PAUSE_IDLE_RETRIES,
} from "@/lib/constants/workbench";
import { executePauseIdleSandboxesActivity } from "../../activities/workbench/pause-idle-sandboxes";
import { executeReconcileStuckSandboxesActivity } from "../../activities/workbench/reconcile-stuck-sandboxes";
import { executeTerminateEndedSandboxesActivity } from "../../activities/workbench/terminate-ended-sandboxes";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Nobody closes a browser tab politely, so idle compute is reclaimed on a clock
// rather than on an event. The terminal and reconcile sweeps ride along: all
// three are cheap scans of the same index, and all three are safe to repeat.
/** Pause idle sandboxes, kill the ones whose assessment is over, and reconcile the strays. */
export const pauseIdleSandboxesFunction = inngest.createFunction(
  {
    id: "workbench-pause-idle-sandboxes",
    retries: WORKBENCH_PAUSE_IDLE_RETRIES,
  },
  { cron: WORKBENCH_PAUSE_IDLE_CRON },
  async ({ step }) => {
    await step.run("pause-idle", () => executePauseIdleSandboxesActivity());

    await step.run("terminate-ended", () =>
      executeTerminateEndedSandboxesActivity(),
    );

    // Keeps the idle-and-terminal invariant true so the final rollup runs
    // against a settled sandbox: fails stuck-creating boxes, retires gone ones.
    await step.run("reconcile-stuck", () =>
      executeReconcileStuckSandboxesActivity(),
    );
  },
);
