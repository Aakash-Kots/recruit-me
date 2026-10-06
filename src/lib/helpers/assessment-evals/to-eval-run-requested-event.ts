import { INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED } from "@/lib/constants/inngest-events";
import type {
  EvalRunRequestedMessage,
  ToEvalRunRequestedEventInput,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The id is the dedupe key every requester shares, so a run requested from
// several places at once is judged once per attempt.
/** The event that requests one attempt of an eval run. */
export function toEvalRunRequestedEvent({
  run,
  organizationId,
}: ToEvalRunRequestedEventInput): EvalRunRequestedMessage {
  return {
    id: `eval-run-${run.runId}-${run.attempt}`,
    name: INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED,
    data: {
      runId: run.runId,
      eval: run.eval,
      organizationId,
      attempt: run.attempt,
    },
  };
}
