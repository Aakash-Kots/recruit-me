import { ASSESSMENT_FREEZE_RETRIES } from "@/lib/constants/assessments";
import { INNGEST_EVENT_ASSESSMENT_FREEZE } from "@/lib/constants/inngest-events";
import { executeFreezeCollaboratorActivity } from "../../activities/assessments/freeze-collaborator";
import { executeMarkRepositoryFrozenActivity } from "../../activities/assessments/mark-repository-frozen";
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
  },
);
