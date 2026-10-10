import {
  ASSESSMENT_EVAL_TERMINAL_STATUSES,
  ASSESSMENT_EVAL_UPSTREAMS,
} from "@/lib/constants/assessment-evals";
import type { IsEvalUpstreamChangedInput } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Only a terminal re-run counts, so a run whose upstream is still being judged
// again isn't offered a re-run that would read the half-finished attempt.
/** Whether an upstream eval this run read has finished a later attempt since. */
export function isEvalUpstreamChanged({
  eval: assessmentEval,
  upstreamAttempts,
  headRuns,
}: IsEvalUpstreamChangedInput): boolean {
  if (upstreamAttempts === null) return false;
  return ASSESSMENT_EVAL_UPSTREAMS[assessmentEval].some((upstream) => {
    const pinnedAttempt = upstreamAttempts[upstream];
    const run = headRuns.find((headRun) => headRun.eval === upstream);
    return (
      pinnedAttempt !== undefined &&
      run !== undefined &&
      ASSESSMENT_EVAL_TERMINAL_STATUSES.includes(run.status) &&
      run.attempt > pinnedAttempt
    );
  });
}
