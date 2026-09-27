import { ROLE_ASSESSMENT_STATUS_LABELS } from "@/lib/constants/assessments";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { StatusTone } from "@/lib/enums/status";
import type {
  RoleAssessmentProgress,
  RoleAssessmentSummary,
} from "@/lib/types/roles";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentLabelsProps = {
  roleAssessment: RoleAssessmentSummary;
};

type RoleAssessmentProgressLineProps = {
  progress: RoleAssessmentProgress;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Labels for an assessment a role cannot send as-is: a draft, or one archived. */
export function RoleAssessmentLabels({ roleAssessment }: RoleAssessmentLabelsProps) {
  return (
    <>
      {roleAssessment.status === RoleAssessmentStatus.Active ? null : (
        <StatusLabel
          tone={StatusTone.Gray}
          label={ROLE_ASSESSMENT_STATUS_LABELS[roleAssessment.status]}
        />
      )}
    </>
  );
}

/** How many of a role's candidates were sent an assessment, are on it, and have submitted it. */
export function RoleAssessmentProgressLine({ progress }: RoleAssessmentProgressLineProps) {
  return (
    <span className="text-muted-foreground font-mono text-xs">
      {progress.sentCount} sent · {progress.openCount} open · {progress.submittedCount} submitted
    </span>
  );
}
