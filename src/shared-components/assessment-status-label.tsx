import {
  ASSESSMENT_STATUS_LABELS_BY_AUDIENCE,
  ASSESSMENT_STATUS_TONES,
} from "@/lib/constants/assessments";
import type { AssessmentStatus, DashboardAudience } from "@/lib/enums/assessments";
import { StatusTone } from "@/lib/enums/status";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentStatusLabelProps = {
  status: AssessmentStatus;
  isOverdue: boolean;
  audience: DashboardAudience;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The status of one assessment as the given audience reads it, with an overdue flag when it applies. */
export function AssessmentStatusLabel({
  status,
  isOverdue,
  audience,
}: AssessmentStatusLabelProps) {
  return (
    <div className="flex items-center gap-1.5">
      <StatusLabel
        tone={ASSESSMENT_STATUS_TONES[audience][status]}
        label={ASSESSMENT_STATUS_LABELS_BY_AUDIENCE[audience][status]}
      />
      {isOverdue ? <StatusLabel tone={StatusTone.Amber} label="Overdue" /> : null}
    </div>
  );
}
