import { ASSESSMENT_FREEZE_RETRIES } from "@/lib/constants/assessments";
import {
  INNGEST_EVENT_ASSESSMENT_FREEZE,
  INNGEST_EVENT_WORKBENCH_REASONING_SNAPSHOT,
} from "@/lib/constants/inngest-events";
import { WORKBENCH_TELEMETRY_LATE_GRACE_MS } from "@/lib/constants/workbench";
import {
  ReasoningSnapshotTrigger,
  SandboxTerminationReason,
} from "@/lib/enums/workbench";
import { isInstrumentedEnvironment } from "@/lib/helpers/assessments/is-instrumented-environment";
import { executeFreezeCollaboratorActivity } from "../../activities/assessments/freeze-collaborator";
import { executeLoadAssessmentEnvironmentActivity } from "../../activities/assessments/load-assessment-environment";
import { executeMarkRepositoryFrozenActivity } from "../../activities/assessments/mark-repository-frozen";
import { executeRollupWorkbenchMetricsActivity } from "../../activities/workbench/rollup-workbench-metrics";
import { executeTerminateSandboxActivity } from "../../activities/workbench/terminate-sandbox";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Fired at submit and at cancel from `ready` or `in_progress`. The candidate keeps
// read access, so they can fork or reference their work, but can no longer push.
/** Downgrade the candidate to read-only and mark the repository frozen. */
export const freezeAssessmentRepositoryFunction = inngest.createFunction(
  {
    id: "assessments-freeze-repository",
    retries: ASSESSMENT_FREEZE_RETRIES,
    singleton: { key: "event.data.assessmentId", mode: "skip" },
  },
  { event: INNGEST_EVENT_ASSESSMENT_FREEZE },
  async ({ event, step }) => {
    const { assessmentId } = event.data;

    // Downgrade before marking: a replay that failed after the GitHub call still
    // re-runs the idempotent downgrade, and the status only moves once it holds.
    await step.run("downgrade-collaborator", () =>
      executeFreezeCollaboratorActivity({ assessmentId }),
    );

    await step.run("mark-frozen", () =>
      executeMarkRepositoryFrozenActivity({ assessmentId }),
    );

    // Last, and a no-op for a local assessment: the work is already frozen in
    // the repository, so the box has nothing left to protect.
    await step.run("terminate-sandbox", () =>
      executeTerminateSandboxActivity({
        assessmentId,
        reason: SandboxTerminationReason.AssessmentFrozen,
      }),
    );

    const environment = await step.run("load-assessment-environment", () =>
      executeLoadAssessmentEnvironmentActivity({ assessmentId }),
    );

    // A local assessment has no behavioral telemetry, so it skips the wait and
    // the rollup entirely; only an instrumented freeze pays the late-telemetry grace.
    if (isInstrumentedEnvironment(environment)) {
      // The last beacon can land after freeze, so settle before the final
      // recompute: this is the one rollup no later batch can correct.
      await step.sleep(
        "await-late-telemetry",
        WORKBENCH_TELEMETRY_LATE_GRACE_MS,
      );

      await step.run("final-metrics-rollup", () =>
        executeRollupWorkbenchMetricsActivity({ assessmentId }),
      );

      // A send, not an inline call: the final reasoning graph can take minutes of
      // model time, and freeze must not wait on it. The hourly scheduler backstops
      // this if it never lands.
      await step.sendEvent("final-reasoning-snapshot", {
        id: `workbench-reasoning-${assessmentId}-final`,
        name: INNGEST_EVENT_WORKBENCH_REASONING_SNAPSHOT,
        data: {
          assessmentId,
          trigger: ReasoningSnapshotTrigger.Final,
        },
      });
    }
  },
);
