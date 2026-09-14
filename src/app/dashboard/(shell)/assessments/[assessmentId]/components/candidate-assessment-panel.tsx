import { notFound } from "next/navigation";
import { AssessmentAcceptance } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-acceptance";
import { AssessmentProgress } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-progress";
import { ASSESSMENT_MIRRORED_STATUSES } from "@/lib/constants/assessments";
import {
  AssessmentEnvironment,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import type {
  AssessmentDashboard,
  AssessmentPullRequestOption,
} from "@/lib/types/assessments";
import { requireUser } from "@/server/auth";
import { loadCandidateAssessmentDashboard } from "@/server/services/assessment-activity/load-assessment-dashboard";
import { listAssessmentPullRequests } from "@/server/services/assessments/list-assessment-pull-requests";
import { loadCandidateAssessment } from "@/server/services/assessments/load-assessment";
import { AssessmentVisibilityDisclosure } from "@/shared-components/assessment-visibility-disclosure";
import { MarkdownContent } from "@/shared-components/markdown-content";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateAssessmentPanelProps = {
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// An assessment belonging to another candidate and one that never existed are
// the same answer, so an id cannot be used to probe for other people's work.
/** Gates access, reads the assessment, and shows the screen for its status. */
export async function CandidateAssessmentPanel({
  assessmentId,
}: CandidateAssessmentPanelProps) {
  const user = await requireUser();
  const detail = await loadCandidateAssessment({
    userId: user.id,
    assessmentId,
  }).catch((error: unknown) => {
    if (error instanceof AssessmentNotFoundError) notFound();
    throw error;
  });

  if (detail.status === AssessmentStatus.Invited) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <AssessmentAcceptance
          assessmentId={detail.id}
          workspaceName={detail.workspaceName}
          briefTitle={detail.briefTitle}
          expectedHours={detail.expectedHours}
          deadlineDays={detail.deadlineDays}
          invitationExpiresAt={detail.invitationExpiresAt}
          dueAt={detail.dueAt}
          displayTimeZone={detail.displayTimeZone}
          hasLinkedGithub={detail.hasLinkedGithub}
          isWorkbench={detail.environment === AssessmentEnvironment.Workbench}
          briefBody={
            detail.briefBody.trim() === "" ? null : (
              <MarkdownContent content={detail.briefBody} />
            )
          }
          disclosure={
            <AssessmentVisibilityDisclosure
              workspaceName={detail.workspaceName}
              disclosure={detail.disclosure}
            />
          }
        />
      </div>
    );
  }

  // The picker is a live GitHub read, so a rate limit or transient failure must
  // leave the page usable rather than 500 it; an empty list prompts a refresh.
  const pullRequests: AssessmentPullRequestOption[] =
    detail.status === AssessmentStatus.InProgress
      ? await listAssessmentPullRequests({
          userId: user.id,
          assessmentId,
        }).catch(() => [])
      : [];

  // Nothing has been read from the repository before work starts, so the mirror
  // is absent rather than a card full of dashes.
  const dashboard: AssessmentDashboard | null =
    ASSESSMENT_MIRRORED_STATUSES.includes(detail.status)
      ? await loadCandidateAssessmentDashboard({
          userId: user.id,
          assessmentId,
        })
      : null;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <AssessmentProgress
        detail={detail}
        pullRequests={pullRequests}
        dashboard={dashboard}
      />
    </div>
  );
}
