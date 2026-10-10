import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import type { AssessmentEvalRunView } from "@/lib/types/assessment-evals";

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
