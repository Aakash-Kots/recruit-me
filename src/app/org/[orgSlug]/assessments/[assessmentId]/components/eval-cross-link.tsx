"use client";

import { useEvalReportUrlState } from "@/hooks/use-eval-report-url-state";
import type { AssessmentEval } from "@/lib/enums/assessment-evals";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalCrossLinkProps = {
  eval: AssessmentEval;
  /** The citation the other report's evidence pane opens on, or null for its default. */
  evidenceId: string | null;
  label: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A quiet link from one eval's report to another's, opened on a given piece of evidence. */
export function EvalCrossLink({
  eval: targetEval,
  evidenceId,
  label,
}: EvalCrossLinkProps) {
  const { showEval } = useEvalReportUrlState();

  return (
    <button
      type="button"
      onClick={() => showEval(targetEval, evidenceId ?? undefined)}
      className="text-primary hover:text-primary/80 w-fit cursor-pointer text-xs font-medium transition-colors"
    >
      {label}
    </button>
  );
}
