import { ASSESSMENT_FOLLOW_UP_JOB_RETRIES } from "@/lib/constants/assessment-follow-ups";
import {
  INNGEST_MAX_EVENT_DELAY_MS,
  INNGEST_EVENT_DELAY_SAFETY_MARGIN_MS,
} from "@/lib/constants/inngest";
import {
  INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_CLOSED,
  INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_OPENED,
} from "@/lib/constants/inngest-events";
import { EmailTemplateKind } from "@/lib/enums/email";
import { AssessmentDeadlineJobDecision } from "@/lib/enums/assessments";
import { resolveFollowUpReminderAt } from "@/lib/helpers/assessment-follow-ups/resolve-follow-up-reminder-at";
import { listSleepHops } from "@/lib/helpers/common/list-sleep-hops";
import { executeExpireFollowUpActivity } from "../../activities/assessments/expire-follow-up";
import { executeSendFollowUpEmailActivity } from "../../activities/assessments/send-follow-up-email";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MAX_SLEEP_MS =
  INNGEST_MAX_EVENT_DELAY_MS - INNGEST_EVENT_DELAY_SAFETY_MARGIN_MS;

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// A window can run past Inngest's 7-day sleep cap, so each wait sleeps in hops,
// keyed on their instant and prefixed per wait so no two step ids collide. A take
// begun before the due date keeps its time limit, so the close may sleep again.
/** Email a candidate their follow-up opened, remind them halfway, and expire it once its time runs out. */
export const runFollowUpWindowFunction = inngest.createFunction(
  {
    id: "assessments-run-follow-up-window",
    retries: ASSESSMENT_FOLLOW_UP_JOB_RETRIES,
    // An ops re-send while the original run still sleeps is dropped.
    singleton: { key: "event.data.assessmentId", mode: "skip" },
    cancelOn: [
      {
        event: INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_CLOSED,
        match: "data.assessmentId",
      },
    ],
    // Only logs: a failed run must never write over a row another path settled.
    onFailure: ({ event }) => {
      console.error(
        `[assessments-run-follow-up-window] gave up on assessment ${event.data.event.data.assessmentId}: ${event.data.error.message}`,
      );
    },
  },
  { event: INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_OPENED },
  async ({ event, step }) => {
    const { assessmentId } = event.data;
    const openedAt = new Date(event.data.openedAt);
    const dueAt = new Date(event.data.dueAt);

    await step.run("send-opened-email", () =>
      executeSendFollowUpEmailActivity({
        assessmentId,
        kind: EmailTemplateKind.FollowUpOpened,
      }),
    );

    const fromMs = await step.run("read-clock", () => Date.now());
    const reminderAt = resolveFollowUpReminderAt({ openedAt, dueAt });
    const reminderHops = listSleepHops({
      fromAt: new Date(fromMs),
      untilAt: reminderAt,
      maxSleepMs: MAX_SLEEP_MS,
    });
    for (const hop of reminderHops) {
      await step.sleepUntil(`sleep-to-reminder-${hop.toISOString()}`, hop);
    }

    await step.run("send-reminder-email", () =>
      executeSendFollowUpEmailActivity({
        assessmentId,
        kind: EmailTemplateKind.FollowUpReminder,
      }),
    );

    const dueHops = listSleepHops({
      fromAt: reminderAt,
      untilAt: dueAt,
      maxSleepMs: MAX_SLEEP_MS,
    });
    for (const hop of dueHops) {
      await step.sleepUntil(`sleep-to-due-${hop.toISOString()}`, hop);
    }

    const atDue = await step.run("expire-at-due", () =>
      executeExpireFollowUpActivity({ assessmentId, requireDue: false }),
    );
    if (atDue.decision !== AssessmentDeadlineJobDecision.NotYetDue) {
      return atDue;
    }

    const expiresAt = new Date(atDue.expiresAt);
    const takeHops = listSleepHops({
      fromAt: dueAt,
      untilAt: expiresAt,
      maxSleepMs: MAX_SLEEP_MS,
    });
    for (const hop of takeHops) {
      await step.sleepUntil(`sleep-to-take-limit-${hop.toISOString()}`, hop);
    }

    return step.run("expire-after-take", () =>
      executeExpireFollowUpActivity({ assessmentId, requireDue: true }),
    );
  },
);
