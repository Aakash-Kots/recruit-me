import {
  ASSESSMENT_EVAL_TERMINAL_STATUSES,
  ASSESSMENT_EVAL_UPSTREAMS,
} from "@/lib/constants/assessment-evals";
import type { AreEvalUpstreamsSettledInput } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// An enabled upstream with no run on the head holds the gate shut: every pinned
// eval gets a run at creation, so a missing one has not been created yet.
/** Whether every enabled upstream of an eval has a terminal run on the same head. */
export function areEvalUpstreamsSettled({
  eval: evalKey,
  enabledEvals,
  runs,
}: AreEvalUpstreamsSettledInput): boolean {
  return ASSESSMENT_EVAL_UPSTREAMS[evalKey]
    .filter((upstream) => enabledEvals.includes(upstream))
    .every((upstream) =>
      runs.some(
        (run) =>
          run.eval === upstream &&
          ASSESSMENT_EVAL_TERMINAL_STATUSES.includes(run.status),
      ),
    );
}
