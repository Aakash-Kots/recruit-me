import { addMilliseconds } from "date-fns";
import {
  ASSESSMENT_DEADLINE_GRACE_MS,
  ASSESSMENT_DEADLINE_JOB_RETRIES,
} from "@/lib/constants/assessments";
import {
  INNGEST_EVENT_ASSESSMENT_FREEZE,
  INNGEST_EVENT_ASSESSMENT_STARTED,
} from "@/lib/constants/inngest-events";
import { executeEnforceAssessmentDeadlineActivity } from "../../activities/assessments/enforce-assessment-deadline";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Time limits are capped at 240 minutes, so one sleep always fits under Inngest's
// 7-day cap. The freeze that every submit or cancel sends ends the sleep early;
// the activity still re-reads the row, so a run that wakes anyway does nothing.
/** Collect a timed assessment's work once its time and the grace have run out. */
export const enforceAssessmentDeadlineFunction = inngest.createFunction(
  {
    id: "assessments-enforce-deadline",
    retries: ASSESSMENT_DEADLINE_JOB_RETRIES,
    // An ops re-send while the original run still sleeps is dropped.
    singleton: { key: "event.data.assessmentId", mode: "skip" },
    cancelOn: [
      {
        event: INNGEST_EVENT_ASSESSMENT_FREEZE,
        match: "data.assessmentId",
      },
    ],
    // Only logs: a failed run must never write over a row another path settled.
    onFailure: ({ event }) => {
      console.error(
        `[assessments-enforce-deadline] gave up on assessment ${event.data.event.data.assessmentId}: ${event.data.error.message}`,
      );
    },
  },
  { event: INNGEST_EVENT_ASSESSMENT_STARTED },
  async ({ event, step }) => {
    const { assessmentId } = event.data;
    const dueAt = new Date(event.data.dueAt);

    await step.sleepUntil(
      "sleep-until-due",
      addMilliseconds(dueAt, ASSESSMENT_DEADLINE_GRACE_MS),
    );

    return step.run("collect-at-deadline", () =>
      executeEnforceAssessmentDeadlineActivity({ assessmentId, dueAt }),
    );
  },
);
