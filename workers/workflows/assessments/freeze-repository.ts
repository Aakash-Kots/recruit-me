import { ASSESSMENT_FREEZE_RETRIES } from "@/lib/constants/assessments";
import { INNGEST_EVENT_ASSESSMENT_FREEZE } from "@/lib/constants/inngest-events";
import { SandboxTerminationReason } from "@/lib/enums/workbench";
import { executeFreezeCollaboratorActivity } from "../../activities/assessments/freeze-collaborator";
import { executeMarkRepositoryFrozenActivity } from "../../activities/assessments/mark-repository-frozen";
import { executeTerminateSandboxActivity } from "../../activities/workbench/terminate-sandbox";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Fired at submit and at cancel-while-in-progress. The candidate keeps read
// access, so they can still fork or reference their work, but can no longer push.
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
  },
);
