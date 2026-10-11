import {
  ASSESSMENT_EVAL_TERMINAL_STATUSES,
  ASSESSMENT_EVAL_UPSTREAMS,
} from "@/lib/constants/assessment-evals";
import type { AssessmentEval } from "@/lib/enums/assessment-evals";
import type { AreEvalUpstreamsSettledInput } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// An enabled upstream with no run on the head holds the gate shut: every pinned
// eval gets a run at creation, so a missing one has not been created yet.
/** The first enabled upstream of an eval with no terminal run on the same head, or null when none is. */
export function findAwaitedEvalUpstream({
  eval: evalKey,
  enabledEvals,
  runs,
}: AreEvalUpstreamsSettledInput): AssessmentEval | null {
  return (
    ASSESSMENT_EVAL_UPSTREAMS[evalKey]
      .filter((upstream) => enabledEvals.includes(upstream))
      .find(
        (upstream) =>
          !runs.some(
            (run) =>
              run.eval === upstream &&
              ASSESSMENT_EVAL_TERMINAL_STATUSES.includes(run.status),
          ),
      ) ?? null
  );
}

/** Whether every enabled upstream of an eval has a terminal run on the same head. */
export function areEvalUpstreamsSettled(
  input: AreEvalUpstreamsSettledInput,
): boolean {
  return findAwaitedEvalUpstream(input) === null;
}
