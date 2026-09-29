import { NonRetriableError } from "inngest";
import {
  ASSESSMENT_EVAL_ORG_CONCURRENCY,
  ASSESSMENT_EVAL_RETRIES,
} from "@/lib/constants/assessment-evals";
import {
  INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED,
  INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZED,
} from "@/lib/constants/inngest-events";
import {
  RECORDING_OBSERVATION_FINALIZE_WAIT,
  RECORDING_OBSERVATION_GLOBAL_CONCURRENCY,
} from "@/lib/constants/recording-observations";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
} from "@/lib/enums/assessment-evals";
import { RecordingObservationWindowOutcome } from "@/lib/enums/recording-observations";
import { executeClaimEvalRunActivity } from "../../activities/assessment-evals/claim-eval-run";
import { executeFailEvalRunActivity } from "../../activities/assessment-evals/fail-eval-run";
import { executeJudgeObservedWorkflowActivity } from "../../activities/assessment-evals/judge-observed-workflow";
import { executeListRecordingObservationWindowsActivity } from "../../activities/assessment-evals/list-recording-observation-windows";
import { executeReadRecordingEvalStampActivity } from "../../activities/assessment-evals/read-recording-eval-stamp";
import { executeRecordRecordingTimelineActivity } from "../../activities/assessment-evals/record-recording-timeline";
import { executeRecordWindowObservationActivity } from "../../activities/assessment-evals/record-window-observation";
import { executeSettleEvalRunActivity } from "../../activities/assessment-evals/settle-eval-run";
import { executeStoreEvalRunResultActivity } from "../../activities/assessment-evals/store-eval-run-result";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Each window is watched and stored in its own step, then judged from the rows. Inngest
// allows two concurrency limits, so the recording's global limit replaces the eval-wide one.
/** Judge one observed-workflow run: claim it, wait for the recording, watch each window, roll up, judge and store. */
export const evaluateObservedWorkflowFunction = inngest.createFunction(
  {
    id: "assessment-evals-observed-workflow",
    retries: ASSESSMENT_EVAL_RETRIES,
    concurrency: [
      {
        key: "event.data.organizationId",
        limit: ASSESSMENT_EVAL_ORG_CONCURRENCY,
      },
      { limit: RECORDING_OBSERVATION_GLOBAL_CONCURRENCY },
    ],
    singleton: { key: "event.data.runId", mode: "skip" },
    onFailure: async ({ event }) => {
      await executeFailEvalRunActivity({
        runId: event.data.event.data.runId,
        attempt: event.data.event.data.attempt,
        error: event.data.error.message,
      });
    },
  },
  {
    event: INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED,
    if: `event.data.eval == '${AssessmentEval.ObservedWorkflow}'`,
  },
  async ({ event, step, logger }) => {
    const { runId, attempt } = event.data;

    const claim = await step.run("claim", () =>
      executeClaimEvalRunActivity({ runId, attempt }),
    );
    if (claim === null) return;
    const { assessmentId } = claim;

    // Finalize runs minutes after submission. An announcement that lands before
    // the wait begins is missed, so the wait times out and the re-read finds it.
    const firstStamp = await step.run("read-recording-stamp", () =>
      executeReadRecordingEvalStampActivity({ assessmentId }),
    );
    if (!firstStamp.isStamped) {
      await step.waitForEvent("await-recording-finalized", {
        event: INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZED,
        if: `async.data.assessmentId == '${assessmentId}'`,
        timeout: RECORDING_OBSERVATION_FINALIZE_WAIT,
      });
    }
    const stamp = firstStamp.isStamped
      ? firstStamp
      : await step.run("reread-recording-stamp", () =>
          executeReadRecordingEvalStampActivity({ assessmentId }),
        );
    if (!stamp.isStamped) {
      throw new NonRetriableError("The screen recording was never finalized");
    }

    const { settleReason } = stamp;
    if (settleReason !== null) {
      await step.run("settle-footage", () =>
        executeSettleEvalRunActivity({
          runId,
          attempt,
          status: AssessmentEvalRunStatus.NotAssessable,
          reason: settleReason,
        }),
      );
      return;
    }

    const list = await step.run("list-windows", () =>
      executeListRecordingObservationWindowsActivity({ assessmentId }),
    );

    // In turn, so a run never holds many video calls open; a window whose retries
    // are spent is logged and left out, and the judge is told it went unobserved.
    let observedWindowCount = 0;
    for (const { key: windowKey } of list.windows) {
      try {
        const outcome = await step.run(`observe-window-${windowKey}`, () =>
          executeRecordWindowObservationActivity({
            runId,
            attempt,
            assessmentId,
            windowKey,
            recordedBefore: list.recordedBefore,
          }),
        );
        if (outcome === RecordingObservationWindowOutcome.Observed) {
          observedWindowCount += 1;
        } else {
          logger.warn("Recording window observation", { runId, attempt, windowKey, outcome });
        }
      } catch (error) {
        logger.warn("Recording window observation failed", {
          runId,
          attempt,
          windowKey,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    if (observedWindowCount === 0) {
      await step.run("settle-unobserved", () =>
        executeSettleEvalRunActivity({
          runId,
          attempt,
          status: AssessmentEvalRunStatus.NotAssessable,
          reason: AssessmentEvalSettleReason.NoObservableFootage,
        }),
      );
      return;
    }

    try {
      await step.run("roll-up-timeline", () =>
        executeRecordRecordingTimelineActivity({ runId, attempt, assessmentId }),
      );
    } catch (error) {
      // The timeline is context for the judge and the sheet, never evidence.
      logger.warn("Recording timeline rollup failed", {
        runId,
        attempt,
        error: error instanceof Error ? error.message : String(error),
      });
    }

    const judgement = await step.run("judge", () =>
      executeJudgeObservedWorkflowActivity({
        runId,
        assessmentId,
        listedWindowCount: list.windows.length,
        omittedWindowCount: list.omittedWindowCount,
      }),
    );

    await step.run("store", () =>
      executeStoreEvalRunResultActivity({ runId, attempt, judgement }),
    );
  },
);
