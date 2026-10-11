import {
  ASSESSMENT_EVAL_CATALOG,
  ASSESSMENT_EVAL_UPSTREAMS,
} from "@/lib/constants/assessment-evals";
import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import type {
  AssessmentEvalRunView,
  EvalRerunLabelInput,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A current completed run is rerunnable server-side, but offering it would only
// invite rerolling a level someone disliked.
/** Whether a manager is offered a re-run: the run failed, was judged under an older prompt, or an eval it read has since re-run. */
export function isEvalRerunOffered(run: AssessmentEvalRunView | null): boolean {
  if (run === null) return false;
  switch (run.status) {
    case AssessmentEvalRunStatus.Failed:
    case AssessmentEvalRunStatus.CitationFailed:
      return true;
    case AssessmentEvalRunStatus.Completed:
      return run.isPromptStale || run.isUpstreamChanged;
    default:
      return false;
  }
}

// The server holds a re-run until its upstream settles, so the button stays
// enabled and says so; a stale prompt outranks a changed upstream.
/** A manager's re-run button label, naming what the re-run will pick up. */
export function toEvalRerunLabel({
  eval: assessmentEval,
  run,
  awaitingUpstream,
}: EvalRerunLabelInput): string {
  if (awaitingUpstream !== null) {
    return `Will run after ${ASSESSMENT_EVAL_CATALOG[awaitingUpstream].label} finishes`;
  }
  if (run?.status !== AssessmentEvalRunStatus.Completed) return "Re-run";
  if (run.isPromptStale) return "Re-run with the current prompt";
  const upstreams = ASSESSMENT_EVAL_UPSTREAMS[assessmentEval]
    .map((upstream) => ASSESSMENT_EVAL_CATALOG[upstream].label)
    .join(" and ");
  return run.isUpstreamChanged
    ? `Re-run with the new ${upstreams} result`
    : "Re-run";
}
