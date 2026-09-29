import { ASSESSMENT_RECORDING_FINALIZE_RETRIES } from "@/lib/constants/assessment-recordings";
import {
  INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZE,
  INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZED,
} from "@/lib/constants/inngest-events";
import { executeFinalizeAssessmentRecordingActivity } from "../../activities/assessment-recordings/finalize-assessment-recording";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Sent at collection with the instant the upload grace runs out, so the sleep is
// minutes long. A run that wakes a moment early is retried by the window guard.
/** Close an assessment's recording, drop its unfinished uploads, and stamp its coverage. */
export const finalizeAssessmentRecordingFunction = inngest.createFunction(
  {
    id: "assessment-recordings-finalize-recording",
    retries: ASSESSMENT_RECORDING_FINALIZE_RETRIES,
    // An ops re-send while the original run still sleeps is dropped.
    singleton: { key: "event.data.assessmentId", mode: "skip" },
    // Only logs: the retention purge stamps whatever a failed run left unstamped.
    onFailure: ({ event }) => {
      console.error(
        `[assessment-recordings-finalize-recording] gave up on assessment ${event.data.event.data.assessmentId}: ${event.data.error.message}`,
      );
    },
  },
  { event: INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZE },
  async ({ event, step }) => {
    const { assessmentId } = event.data;

    await step.sleepUntil(
      "sleep-until-upload-window-closed",
      new Date(event.data.finalizeAt),
    );

    const finalized = await step.run("finalize", () =>
      executeFinalizeAssessmentRecordingActivity({ assessmentId }),
    );

    // Wakes an observed-workflow eval waiting on the coverage stamp.
    await step.sendEvent("announce-finalized", {
      name: INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZED,
      id: `assessment-recording-finalized-${assessmentId}`,
      data: { assessmentId },
    });

    return finalized;
  },
);
