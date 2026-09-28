import { redirect } from "next/navigation";
import { FollowUpSession } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/follow-up/components/follow-up-session";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { buildCandidateAssessmentRoute } from "@/lib/helpers/routes/build-candidate-assessment-route";
import { requireUser } from "@/server/auth";
import { loadFollowUpWorkbench } from "@/server/services/assessment-follow-ups/load-follow-up-workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FollowUpPageProps = {
  params: Promise<{ assessmentId: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const OPEN_FOLLOW_UP_STATUSES: readonly AssessmentFollowUpStatus[] = [
  AssessmentFollowUpStatus.Pending,
  AssessmentFollowUpStatus.InProgress,
];

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** The recorded follow-up workbench; the layout has already gated access. */
export default async function FollowUpPage({ params }: FollowUpPageProps) {
  const { assessmentId } = await params;
  const user = await requireUser();
  const view = await loadFollowUpWorkbench({ userId: user.id, assessmentId });

  // A follow-up finished or expired between the layout's read and this one.
  if (!OPEN_FOLLOW_UP_STATUSES.includes(view.followUp.status)) {
    redirect(buildCandidateAssessmentRoute({ assessmentId }));
  }

  return <FollowUpSession view={view} />;
}
