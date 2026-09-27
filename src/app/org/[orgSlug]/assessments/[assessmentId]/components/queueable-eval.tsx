import type { ReactNode } from "react";
import { EvalRunSlot } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-rerun-controls";
import { isEvalRerunOffered } from "@/lib/helpers/assessment-evals/is-eval-rerun-offered";
import { toQueuedEvalView } from "@/lib/helpers/assessment-evals/to-queued-eval-view";
import type { AssessmentEvalView } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type QueueableEvalProps = {
  view: AssessmentEvalView;
  isManager: boolean;
  render: (view: AssessmentEvalView) => ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Both renderings are drawn on the server up front, so a re-run can flip to
// queued at once without the client knowing how an eval is laid out.
/** An eval's tile or sheet, with a queued twin whenever the viewer could re-run it. */
export function QueueableEval({ view, isManager, render }: QueueableEvalProps) {
  if (!isManager || !isEvalRerunOffered(view.run)) return render(view);

  return (
    <EvalRunSlot
      eval={view.eval}
      settled={render(view)}
      queued={render(toQueuedEvalView(view))}
    />
  );
}
