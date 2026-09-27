// Re-sends the deadline and start-window jobs for timed assessments still open
// past the instant their job should have closed them. Usage:
//   bun run ops:send-deadline-jobs --stuck
//   bun run ops:send-deadline-jobs --assessment <id>
import { parseArgs } from "node:util";
import { env } from "@/env";
import {
  INNGEST_EVENT_ASSESSMENT_START_WINDOW_OPENED,
  INNGEST_EVENT_ASSESSMENT_STARTED,
} from "@/lib/constants/inngest-events";
import { AssessmentDeadlineJob } from "@/lib/enums/assessments";
import type { StuckTimedAssessment } from "@/lib/types/assessments";
import { inngest } from "@/server/inngest";
import { listStuckTimedAssessments } from "@/server/services/assessments/list-stuck-timed-assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DeadlineJobEvents = Parameters<typeof inngest.send>[0];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The suffix lets a re-send inside Inngest's 24-hour dedup window still enqueue;
// the job's singleton drops it if the original run is somehow still alive.
/** The events that restart the jobs each stuck row is waiting on. */
function toDeadlineJobEvents(
  stuckRows: StuckTimedAssessment[],
  sentAt: number,
): DeadlineJobEvents {
  return stuckRows.map((stuck) =>
    stuck.job === AssessmentDeadlineJob.EnforceDeadline
      ? {
          id: `assessment-started-${stuck.assessmentId}-ops-${sentAt}`,
          // Both names widen to string across the branches without these.
          name: INNGEST_EVENT_ASSESSMENT_STARTED as typeof INNGEST_EVENT_ASSESSMENT_STARTED,
          data: {
            assessmentId: stuck.assessmentId,
            dueAt: stuck.dueAt.toISOString(),
          },
        }
      : {
          id: `assessment-start-window-${stuck.assessmentId}-ops-${sentAt}`,
          name: INNGEST_EVENT_ASSESSMENT_START_WINDOW_OPENED as typeof INNGEST_EVENT_ASSESSMENT_START_WINDOW_OPENED,
          data: {
            assessmentId: stuck.assessmentId,
            startBy: stuck.startBy.toISOString(),
          },
        },
  );
}

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

const { values } = parseArgs({
  options: {
    stuck: { type: "boolean" },
    assessment: { type: "string" },
  },
  strict: true,
});

if ((values.stuck === true) === (values.assessment !== undefined)) {
  console.error(
    "Usage: bun run ops:send-deadline-jobs --stuck | --assessment <id>",
  );
  process.exit(1);
}

// The Inngest client sends to the cloud unless told about a dev server, and a
// bare shell has neither the dev server URL nor a production event key.
if (
  process.env.INNGEST_DEV === undefined &&
  env.INNGEST_EVENT_KEY === undefined
) {
  console.warn(
    "Neither INNGEST_DEV nor INNGEST_EVENT_KEY is set. For a local stack, run with INNGEST_DEV=<dev server url>.",
  );
}

const now = new Date();
const stuck = await listStuckTimedAssessments({
  now,
  assessmentId: values.assessment,
});

if (stuck.length === 0) {
  console.log("No timed assessment is past its deadline or start window.");
  process.exit(0);
}

// The job's target is already past, so each run's sleep returns at once and the
// verifying service acts or exits.
await inngest.send(toDeadlineJobEvents(stuck, now.getTime()));

console.table(
  stuck.map((row) => ({
    assessment: row.assessmentId,
    job: row.job,
    at:
      row.job === AssessmentDeadlineJob.EnforceDeadline
        ? row.dueAt.toISOString()
        : row.startBy.toISOString(),
  })),
);

process.exit(0);
