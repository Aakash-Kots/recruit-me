import { addMilliseconds } from "date-fns";
import {
  ASSESSMENT_DEADLINE_GRACE_MS,
  ASSESSMENT_DEADLINE_JOB_RETRIES,
} from "@/lib/constants/assessments";
import {
  INNGEST_MAX_EVENT_DELAY_MS,
  INNGEST_EVENT_DELAY_SAFETY_MARGIN_MS,
} from "@/lib/constants/inngest";
import {
  INNGEST_EVENT_ASSESSMENT_FREEZE,
  INNGEST_EVENT_ASSESSMENT_START_WINDOW_OPENED,
} from "@/lib/constants/inngest-events";
import { listSleepHops } from "@/lib/helpers/common/list-sleep-hops";
import { executeExpireUnstartedAssessmentActivity } from "../../activities/assessments/expire-unstarted-assessment";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// A start window can run to 30 days, past Inngest's 7-day sleep cap, so the run
// sleeps in hops. The clock is memoised and each hop is keyed on its instant, so
// a replay rebuilds the same step ids.
/** Expire a timed assessment nobody started once its window and the grace have run out. */
export const expireUnstartedAssessmentFunction = inngest.createFunction(
  {
    id: "assessments-expire-unstarted",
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
        `[assessments-expire-unstarted] gave up on assessment ${event.data.event.data.assessmentId}: ${event.data.error.message}`,
      );
    },
  },
  { event: INNGEST_EVENT_ASSESSMENT_START_WINDOW_OPENED },
  async ({ event, step }) => {
    const { assessmentId } = event.data;
    const startBy = new Date(event.data.startBy);

    const fromMs = await step.run("read-clock", () => Date.now());
    const hops = listSleepHops({
      fromAt: new Date(fromMs),
      untilAt: addMilliseconds(startBy, ASSESSMENT_DEADLINE_GRACE_MS),
      maxSleepMs:
        INNGEST_MAX_EVENT_DELAY_MS - INNGEST_EVENT_DELAY_SAFETY_MARGIN_MS,
    });
    for (const hop of hops) {
      await step.sleepUntil(`sleep-until-${hop.toISOString()}`, hop);
    }

    return step.run("expire-if-unstarted", () =>
      executeExpireUnstartedAssessmentActivity({ assessmentId, startBy }),
    );
  },
);
