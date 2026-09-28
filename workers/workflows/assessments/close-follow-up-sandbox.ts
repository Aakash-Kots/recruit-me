import { ASSESSMENT_FOLLOW_UP_CLOSE_RETRIES } from "@/lib/constants/assessment-follow-ups";
import { INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_CLOSED } from "@/lib/constants/inngest-events";
import { executeCaptureFollowUpFinalDiffActivity } from "../../activities/assessments/capture-follow-up-final-diff";
import { executeTerminateFollowUpSandboxActivity } from "../../activities/assessments/terminate-follow-up-sandbox";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Fired by every way a follow-up closes: finished, expired, or its assessment
// completed or cancelled. The diff is best-effort, but the box always dies.
/** Save a closed follow-up's edits against the submitted commit, then kill its box. */
export const closeFollowUpSandboxFunction = inngest.createFunction(
  {
    id: "assessments-close-follow-up-sandbox",
    retries: ASSESSMENT_FOLLOW_UP_CLOSE_RETRIES,
    singleton: { key: "event.data.assessmentId", mode: "skip" },
  },
  { event: INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_CLOSED },
  async ({ event, step }) => {
    const { assessmentId } = event.data;

    try {
      await step.run("capture-final-diff", () =>
        executeCaptureFollowUpFinalDiffActivity({ assessmentId }),
      );
    } catch (error) {
      // A StepError: the retries are spent, and a box left running past its
      // follow-up would bill for nothing, so teardown still goes ahead.
      console.error(
        `[assessments-close-follow-up-sandbox] final diff lost for assessment ${assessmentId}:`,
        error instanceof Error ? error.message : error,
      );
    }

    await step.run("terminate-follow-up-sandbox", () =>
      executeTerminateFollowUpSandboxActivity({ assessmentId }),
    );
  },
);
