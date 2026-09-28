import { describeStartWindow } from "@/lib/helpers/assessments/describe-timed-format";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { PinnedFollowUpSummary } from "@/lib/types/assessment-follow-ups";
import type { AssessmentVisibilityDisclosure as AssessmentVisibilityDisclosureEntry } from "@/lib/types/assessments";
import { AssessmentVisibilityDisclosure } from "@/shared-components/assessment-visibility-disclosure";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FollowUpAcceptanceNoticeProps = {
  workspaceName: string;
  pinnedFollowUp: PinnedFollowUpSummary;
  disclosure: AssessmentVisibilityDisclosureEntry;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Said before accepting so the recording is never a surprise; the one Accept
// acknowledgement covers it, and the follow-up asks for its own consent later.
/** The recorded follow-up a submission will open, as the invitation shows it. */
export function FollowUpAcceptanceNotice({
  workspaceName,
  pinnedFollowUp,
  disclosure,
}: FollowUpAcceptanceNoticeProps) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted-foreground text-sm text-pretty">
        After you submit: a recorded follow-up —{" "}
        {pluralize(pinnedFollowUp.questionCount, "question")}, about{" "}
        {pinnedFollowUp.totalSuggestedMinutes} minutes, to begin within{" "}
        {describeStartWindow(pinnedFollowUp.windowHours)}.
      </p>
      <AssessmentVisibilityDisclosure
        workspaceName={workspaceName}
        disclosure={disclosure}
        title="What the follow-up records"
      />
    </div>
  );
}
