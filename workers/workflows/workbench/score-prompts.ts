import { INNGEST_EVENT_WORKBENCH_PROMPTS_SCORE } from "@/lib/constants/inngest-events";
import {
  WORKBENCH_PROMPT_SCORE_CONCURRENCY,
  WORKBENCH_PROMPT_SCORE_RETRIES,
  WORKBENCH_TELEMETRY_LATE_GRACE_MS,
} from "@/lib/constants/workbench";
import { executeListPendingPromptSessionsActivity } from "../../activities/workbench/list-pending-prompt-sessions";
import { executeMarkWorkbenchPromptsFailedActivity } from "../../activities/workbench/mark-workbench-prompts-failed";
import { executeScoreWorkbenchSessionPromptsActivity } from "../../activities/workbench/score-workbench-session-prompts";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Sent once at submission. Sessions are scored in turn, one judge call each,
// and a session whose step has exhausted its retries is settled as failed
// without taking the rest of the assessment down with it.
/** Score every prompt of a submitted workbench assessment, one call per session. */
export const scoreWorkbenchPromptsFunction = inngest.createFunction(
  {
    id: "workbench-score-prompts",
    retries: WORKBENCH_PROMPT_SCORE_RETRIES,
    concurrency: { limit: WORKBENCH_PROMPT_SCORE_CONCURRENCY },
    onFailure: async ({ event }) => {
      await executeMarkWorkbenchPromptsFailedActivity({
        assessmentId: event.data.event.data.assessmentId,
        agentSessionId: null,
      });
    },
  },
  { event: INNGEST_EVENT_WORKBENCH_PROMPTS_SCORE },
  async ({ event, step }) => {
    const { assessmentId } = event.data;

    // The same settle the freeze rollup pays: the daemon's last telemetry batch
    // can land after the candidate has already submitted.
    await step.sleep("await-late-telemetry", WORKBENCH_TELEMETRY_LATE_GRACE_MS);

    const sessionIds = await step.run("list-sessions", () =>
      executeListPendingPromptSessionsActivity({ assessmentId }),
    );

    for (const agentSessionId of sessionIds) {
      try {
        await step.run(`score-session-${agentSessionId}`, () =>
          executeScoreWorkbenchSessionPromptsActivity({
            assessmentId,
            agentSessionId,
          }),
        );
      } catch {
        // A StepError: this session's retries are spent; the next still runs.
        await step.run(`mark-failed-${agentSessionId}`, () =>
          executeMarkWorkbenchPromptsFailedActivity({
            assessmentId,
            agentSessionId,
          }),
        );
      }
    }
  },
);
