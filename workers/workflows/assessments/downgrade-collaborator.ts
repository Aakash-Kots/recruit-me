import { ASSESSMENT_FREEZE_RETRIES } from "@/lib/constants/assessments";
import { INNGEST_EVENT_ASSESSMENT_COLLABORATOR_DOWNGRADE } from "@/lib/constants/inngest-events";
import { executeFreezeCollaboratorActivity } from "../../activities/assessments/freeze-collaborator";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Deliberately not a singleton: a Start that lost to a cancel can have pushed
// access up while the cancel's freeze sleeps, and a skipped rollback would keep it.
/** Downgrade the candidate to read-only, with none of the freeze's bookkeeping. */
export const downgradeAssessmentCollaboratorFunction = inngest.createFunction(
  {
    id: "assessments-downgrade-collaborator",
    retries: ASSESSMENT_FREEZE_RETRIES,
  },
  { event: INNGEST_EVENT_ASSESSMENT_COLLABORATOR_DOWNGRADE },
  async ({ event, step }) => {
    const { assessmentId } = event.data;

    await step.run("downgrade-collaborator", () =>
      executeFreezeCollaboratorActivity({ assessmentId }),
    );
  },
);
