import { CAPTURE_EAGER_ANNOTATION_KINDS } from "@/lib/constants/capture";
import {
  INNGEST_EVENT_ASSESSMENT_EVALS_REQUESTED,
  INNGEST_EVENT_CAPTURE_ANNOTATION_REQUESTED,
} from "@/lib/constants/inngest-events";
import { SESSION_RECORD_BUILD_RETRIES } from "@/lib/constants/session-record";
import { awaitRecordingEvalStamp } from "../../activities/assessment-evals/await-recording-eval-stamp";
import { executeProjectCaptureScopeActivity } from "../../activities/capture/project-capture-scope";
import { executeBuildSessionRecordActivity } from "../../activities/session-record/build-session-record";
import { executeClaimSessionRecordActivity } from "../../activities/session-record/claim-session-record";
import { executeFailSessionRecordActivity } from "../../activities/session-record/fail-session-record";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Sleeps out the ingest grace, then projects once more so the freeze reads
// every late event. A resend after the record is ready builds nothing.
/** Freeze an attempt's L1 rows and rule metrics into its session record once ingest closes. */
export const sessionRecordBuildFunction = inngest.createFunction(
  {
    id: "session-record-build",
    retries: SESSION_RECORD_BUILD_RETRIES,
    concurrency: { key: "event.data.assessmentId", limit: 1 },
    onFailure: async ({ event, error }) => {
      const { assessmentId, headSha } = event.data.event.data;
      console.error(
        `[session-record-build] gave up on assessment ${assessmentId}: ${error.message}`,
      );
      await executeFailSessionRecordActivity({ assessmentId, headSha });
    },
  },
  { event: INNGEST_EVENT_ASSESSMENT_EVALS_REQUESTED },
  async ({ event, step, logger }) => {
    const { assessmentId, headSha } = event.data;

    const claim = await step.run("read-or-claim", () =>
      executeClaimSessionRecordActivity({ assessmentId, headSha }),
    );
    if (claim === null) {
      logger.info("No capture scope to freeze", { assessmentId });
      return null;
    }
    const { sessionRecordId, scopeId } = claim;
    if (!claim.isReady) {
      await step.sleepUntil("await-ingest-close", new Date(claim.cutoffAt));
      await awaitRecordingEvalStamp({
        step,
        assessmentId,
        isTimeoutFatal: false,
      });

      await step.run("project", () =>
        executeProjectCaptureScopeActivity({ scopeId }),
      );
      await step.run("build", () =>
        executeBuildSessionRecordActivity({ sessionRecordId }),
      );
    }

    // A ready record announces too, so a resend restarts labelling a lost
    // announce never began. No event id: the labeller skips a completed run.
    await step.sendEvent(
      "announce",
      CAPTURE_EAGER_ANNOTATION_KINDS.map((kind) => ({
        name: INNGEST_EVENT_CAPTURE_ANNOTATION_REQUESTED,
        data: { sessionRecordId, kind },
      })),
    );

    return { sessionRecordId };
  },
);
