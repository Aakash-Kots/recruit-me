import { ROLE_ASSESSMENT_STATUS_LABELS } from "@/lib/constants/assessments";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { cn } from "@/lib/helpers/common/cn";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentStatusSuffixProps = {
  status: RoleAssessmentStatus;
  /** Sizes the text to the title it follows. */
  className: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Active is the normal state of an assessment, so only a draft or an archived one is called out.
/** A quiet italic "(draft)" or "(archived)" set after an assessment's title; nothing when it is active. */
export function RoleAssessmentStatusSuffix({ status, className }: RoleAssessmentStatusSuffixProps) {
  if (status === RoleAssessmentStatus.Active) return null;

  return (
    <span className={cn("text-muted-foreground shrink-0 font-light italic", className)}>
      ({ROLE_ASSESSMENT_STATUS_LABELS[status].toLowerCase()})
    </span>
  );
}
