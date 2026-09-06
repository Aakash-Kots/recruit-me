import { ASSESSMENT_RECONCILE_RETRIES } from "@/lib/constants/assessments";
import { INNGEST_EVENT_ASSESSMENT_ACTIVITY_RECONCILE } from "@/lib/constants/inngest-events";
import { executeReconcileCommitsActivity } from "../../activities/assessment-activity/reconcile-commits";
import { executeReconcilePullRequestsActivity } from "../../activities/assessment-activity/reconcile-pull-requests";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Pull requests first, so a newly discovered one has its head ref walked in the
// same run rather than a run later. Singleton because submit and the overdue
// sweep routinely land together, and the second would only re-read what the
// first is already reading.
/** Re-read one assessment's activity from GitHub, filling anything a delivery missed. */
export const reconcileAssessmentActivityFunction = inngest.createFunction(
  {
    id: "assessment-activity-reconcile",
    retries: ASSESSMENT_RECONCILE_RETRIES,
    singleton: { key: "event.data.assessmentId", mode: "skip" },
  },
  { event: INNGEST_EVENT_ASSESSMENT_ACTIVITY_RECONCILE },
  async ({ event, step }) => {
    const { assessmentId } = event.data;

    const pullRequests = await step.run("reconcile-pull-requests", () =>
      executeReconcilePullRequestsActivity({ assessmentId }),
    );

    const commits = await step.run("reconcile-commits", () =>
      executeReconcileCommitsActivity({ assessmentId }),
    );

    return { ...pullRequests, ...commits };
  },
);
