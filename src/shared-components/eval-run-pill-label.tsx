import { HourglassMedium } from "@phosphor-icons/react/ssr";
import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import type { ToEvalRunPillInput } from "@/lib/types/assessment-evals";
import type { AssessmentSectionPill } from "@/lib/types/assessments";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalRunPillLabelProps = {
  view: ToEvalRunPillInput;
  pill: AssessmentSectionPill;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A run's state pill, with an hourglass while the run is still queued or judging. */
export function EvalRunPillLabel({ view, pill }: EvalRunPillLabelProps) {
  const isInFlight =
    view.run?.status === AssessmentEvalRunStatus.Pending ||
    view.run?.status === AssessmentEvalRunStatus.Running;

  return (
    <StatusLabel
      tone={pill.tone}
      label={pill.label}
      icon={isInFlight ? HourglassMedium : undefined}
    />
  );
}
