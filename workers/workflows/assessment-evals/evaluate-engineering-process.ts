import {
  ASSESSMENT_EVAL_GLOBAL_CONCURRENCY,
  ASSESSMENT_EVAL_ORG_CONCURRENCY,
  ASSESSMENT_EVAL_PROCESS_COMMIT_POLL_MS,
  ASSESSMENT_EVAL_PROCESS_COMMIT_POLL_ROUNDS,
  ASSESSMENT_EVAL_RETRIES,
} from "@/lib/constants/assessment-evals";
import { INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED } from "@/lib/constants/inngest-events";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
} from "@/lib/enums/assessment-evals";
import { executeClaimEvalRunActivity } from "../../activities/assessment-evals/claim-eval-run";
import { executeFailEvalRunActivity } from "../../activities/assessment-evals/fail-eval-run";
import { executeJudgeEngineeringProcessActivity } from "../../activities/assessment-evals/judge-engineering-process";
import { executeListSubmissionCommitsActivity } from "../../activities/assessment-evals/list-submission-commits";
import { executeReadSubmissionCommitIngestActivity } from "../../activities/assessment-evals/read-submission-commit-ingest";
import { executeSettleEvalRunActivity } from "../../activities/assessment-evals/settle-eval-run";
import { executeStoreEvalRunResultActivity } from "../../activities/assessment-evals/store-eval-run-result";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Only SHAs and counts cross a step; the judge re-reads the history itself, so
// a database blip in store never re-bills the model. Reconcile is sent with the
// evals at submit, so the run waits a bounded time for the commits to land.
/** Judge one engineering-process run: claim it, list its commits, wait for them, judge and store. */
export const evaluateEngineeringProcessFunction = inngest.createFunction(
  {
    id: "assessment-evals-engineering-process",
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
    if: `event.data.eval == '${AssessmentEval.EngineeringProcess}'`,
  },
  async ({ event, step }) => {
    const { runId, attempt } = event.data;

    // Null when the run is not pending or has moved on to a newer attempt.
    const claim = await step.run("claim", () =>
      executeClaimEvalRunActivity({ runId, attempt }),
    );
    if (claim === null) return;

    const submission = await step.run("list-submission-commits", () =>
      executeListSubmissionCommitsActivity({
        runId,
        attempt,
        assessmentId: claim.assessmentId,
        headSha: claim.headSha,
      }),
    );
    if (!submission.isAvailable) return;

    // Judges whatever has landed once the rounds run out; coverage reports the rest.
    let ingest = await step.run("await-commits-1", () =>
      executeReadSubmissionCommitIngestActivity({
        assessmentId: claim.assessmentId,
        shas: submission.shas,
      }),
    );
    for (
      let round = 2;
      ingest.missingShaCount > 0 &&
      round <= ASSESSMENT_EVAL_PROCESS_COMMIT_POLL_ROUNDS;
      round += 1
    ) {
      await step.sleep(
        `await-commits-sleep-${round}`,
        ASSESSMENT_EVAL_PROCESS_COMMIT_POLL_MS,
      );
      ingest = await step.run(`await-commits-${round}`, () =>
        executeReadSubmissionCommitIngestActivity({
          assessmentId: claim.assessmentId,
          shas: submission.shas,
        }),
      );
    }

    if (ingest.countedCandidateCommitCount === 0) {
      await step.run("settle", () =>
        executeSettleEvalRunActivity({
          runId,
          attempt,
          status: AssessmentEvalRunStatus.Skipped,
          reason: AssessmentEvalSettleReason.NoCandidateCommits,
        }),
      );
      return;
    }

    const judgement = await step.run("judge", () =>
      executeJudgeEngineeringProcessActivity({
        assessmentId: claim.assessmentId,
        submissionShas: submission.shas,
        totalCommitCount: submission.totalCommitCount,
      }),
    );

    await step.run("store", () =>
      executeStoreEvalRunResultActivity({ runId, attempt, judgement }),
    );
  },
);
