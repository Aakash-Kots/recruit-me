import { ASSESSMENT_BRIEF_STATUS_LABELS } from "@/lib/constants/assessments";
import { AssessmentBriefStatus } from "@/lib/enums/assessments";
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

/** Labels for an assessment a role cannot send as-is: a draft brief, or one taken off the role. */
export function RoleAssessmentLabels({ roleAssessment }: RoleAssessmentLabelsProps) {
  return (
    <>
      {roleAssessment.brief.status === AssessmentBriefStatus.Draft ? (
        <StatusLabel
          tone={StatusTone.Gray}
          label={ASSESSMENT_BRIEF_STATUS_LABELS[roleAssessment.brief.status]}
        />
      ) : null}
      {roleAssessment.archivedAt === null ? null : (
        <StatusLabel tone={StatusTone.Gray} label="Archived" />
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
