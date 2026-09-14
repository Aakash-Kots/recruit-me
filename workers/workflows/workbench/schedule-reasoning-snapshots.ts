import { INNGEST_EVENT_WORKBENCH_REASONING_SNAPSHOT } from "@/lib/constants/inngest-events";
import {
  WORKBENCH_REASONING_SCHEDULE_CRON,
  WORKBENCH_REASONING_SCHEDULE_RETRIES,
} from "@/lib/constants/workbench";
import { executeListReasoningSnapshotCandidatesActivity } from "../../activities/workbench/list-reasoning-snapshot-candidates";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// One pass an hour: the candidate list sweeps orphaned pending rows, gates each
// in-progress assessment on new counted commits, and backstops any final run the
// freeze-time send never settled. The dedup id folds a repeat enqueue of the same
// work into one, and singleton skip keeps two overlapping crons from both running.
/** Fan a reasoning snapshot out to every assessment that has earned one this hour. */
export const scheduleReasoningSnapshotsFunction = inngest.createFunction(
  {
    id: "workbench-schedule-reasoning-snapshots",
    retries: WORKBENCH_REASONING_SCHEDULE_RETRIES,
    singleton: { mode: "skip" },
  },
  { cron: WORKBENCH_REASONING_SCHEDULE_CRON },
  async ({ step }) => {
    const { candidates } = await step.run("list-candidates", () =>
      executeListReasoningSnapshotCandidatesActivity(),
    );

    if (candidates.length === 0) return;

    await step.sendEvent(
      "enqueue-snapshots",
      candidates.map((candidate) => ({
        id: `workbench-reasoning-${candidate.assessmentId}-${candidate.dedupKey}`,
        name: INNGEST_EVENT_WORKBENCH_REASONING_SNAPSHOT,
        data: {
          assessmentId: candidate.assessmentId,
          trigger: candidate.trigger,
        },
      })),
    );
  },
);
