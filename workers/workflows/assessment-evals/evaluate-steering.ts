import {
  ASSESSMENT_EVAL_GLOBAL_CONCURRENCY,
  ASSESSMENT_EVAL_ORG_CONCURRENCY,
  ASSESSMENT_EVAL_RETRIES,
  STEERING_RECORD_WAIT_TIMEOUT,
} from "@/lib/constants/assessment-evals";
import { INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED } from "@/lib/constants/inngest-events";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
} from "@/lib/enums/assessment-evals";
import { executeBuildEvalIncidentsActivity } from "../../activities/assessment-evals/build-eval-incidents";
import { executeCheckIncidentFootageActivity } from "../../activities/assessment-evals/check-incident-footage";
import { executeClaimEvalRunActivity } from "../../activities/assessment-evals/claim-eval-run";
import { executeFailEvalRunActivity } from "../../activities/assessment-evals/fail-eval-run";
import { executeListIncidentClipsActivity } from "../../activities/assessment-evals/list-incident-clips";
import { executeObserveIncidentClipActivity } from "../../activities/assessment-evals/observe-incident-clip";
import { executePinEvalRunInputsActivity } from "../../activities/assessment-evals/pin-eval-run-inputs";
import { executeSettleEvalRunActivity } from "../../activities/assessment-evals/settle-eval-run";
import { inngest } from "../inngest-client";
import { sessionRecordBuildFunction } from "../session-record/build";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// The judge is being rebuilt on the capture layers: a run pins its inputs, stores its
// incidents and watches the recording around them, then still settles as not assessable.
/** Build one steering run's incidents, check the recording around them, then settle it while the judge is rebuilt. */
export const evaluateSteeringFunction = inngest.createFunction(
  {
    id: "assessment-evals-steering",
    retries: ASSESSMENT_EVAL_RETRIES,
    concurrency: [
      {
        key: "event.data.organizationId",
        limit: ASSESSMENT_EVAL_ORG_CONCURRENCY,
      },
      { limit: ASSESSMENT_EVAL_GLOBAL_CONCURRENCY },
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
    if: `event.data.eval == '${AssessmentEval.Steering}'`,
  },
  async ({ event, step }) => {
    const { runId, attempt } = event.data;

    const claim = await step.run("claim", () =>
      executeClaimEvalRunActivity({ runId, attempt }),
    );
    if (claim === null) return;
    const { assessmentId, headSha } = claim;

    const built = await step.invoke("session-record", {
      function: sessionRecordBuildFunction,
      data: { assessmentId, headSha },
      timeout: STEERING_RECORD_WAIT_TIMEOUT,
    });
    if (built !== null) {
      const { sessionRecordId } = built;
      const pinned = await step.run("pin-inputs", () =>
        executePinEvalRunInputsActivity({
          runId,
          attempt,
          assessmentId,
          headSha,
          sessionRecordId,
        }),
      );
      if (pinned === null) return;

      const incidents = await step.run("build-incidents", () =>
        executeBuildEvalIncidentsActivity({
          runId,
          attempt,
          sessionRecordId,
          assessmentId,
          headSha,
          codeAttempt: pinned.codeAttempt,
        }),
      );

      if (incidents.incidentCount > 0) {
        const footage = await step.run("check-footage", () =>
          executeCheckIncidentFootageActivity({
            runId,
            attempt,
            sessionRecordId,
          }),
        );
        if (footage.isObservable) {
          const clips = await step.run("list-incident-clips", () =>
            executeListIncidentClipsActivity({
              runId,
              attempt,
              sessionRecordId,
              assessmentId,
            }),
          );
          // One clip per step, in turn, so each spends against what the last one billed.
          for (const clip of clips) {
            await step.run(`observe-clip-${clip.clipKey}`, () =>
              executeObserveIncidentClipActivity({
                runId,
                attempt,
                sessionRecordId,
                assessmentId,
                ...clip,
              }),
            );
          }
        }
      }
    }

    await step.run("settle", () =>
      executeSettleEvalRunActivity({
        runId,
        attempt,
        status: AssessmentEvalRunStatus.NotAssessable,
        reason: AssessmentEvalSettleReason.BeingRebuilt,
      }),
    );
  },
);
