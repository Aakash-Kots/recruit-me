import { ASSESSMENT_STATUS_LABELS } from "@/lib/constants/assessments";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { Badge } from "@/shadcn-components/badge";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentStatusBadgeProps = {
  status: AssessmentStatus;
  isOverdue?: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Green while it is moving forward, muted once it is closed, destructive only
// where a candidate walked away or a run failed to provision.
const BADGE_VARIANT_BY_STATUS: Record<
  AssessmentStatus,
  "default" | "secondary" | "outline" | "destructive"
> = {
  [AssessmentStatus.Invited]: "outline",
  [AssessmentStatus.Accepted]: "secondary",
  [AssessmentStatus.InProgress]: "default",
  [AssessmentStatus.Submitted]: "default",
  [AssessmentStatus.Completed]: "secondary",
  [AssessmentStatus.Declined]: "destructive",
  [AssessmentStatus.Expired]: "destructive",
  [AssessmentStatus.Cancelled]: "secondary",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The status of one assessment, with an overdue flag when it applies. */
export function AssessmentStatusBadge({
  status,
  isOverdue = false,
}: AssessmentStatusBadgeProps) {
  return (
    <div className="flex items-center gap-1.5">
      <Badge variant={BADGE_VARIANT_BY_STATUS[status]}>
        {ASSESSMENT_STATUS_LABELS[status]}
      </Badge>
      {isOverdue ? <Badge variant="destructive">Overdue</Badge> : null}
    </div>
  );
}
