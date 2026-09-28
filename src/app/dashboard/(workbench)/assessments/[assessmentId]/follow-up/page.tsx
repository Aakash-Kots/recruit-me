import { ArrowLeft } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { buildCandidateAssessmentRoute } from "@/lib/helpers/routes/build-candidate-assessment-route";
import { requireUser } from "@/server/auth";
import { loadCandidateAssessment } from "@/server/services/assessments/load-assessment";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FollowUpPageProps = {
  params: Promise<{ assessmentId: string }>;
};

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

// The layout has already gated access; the recording workbench replaces this shell.
/** Where a candidate who agreed to the follow-up lands to answer it. */
export default async function FollowUpPage({ params }: FollowUpPageProps) {
  const { assessmentId } = await params;
  const user = await requireUser();
  const detail = await loadCandidateAssessment({
    userId: user.id,
    assessmentId,
  });
  const assessmentRoute = buildCandidateAssessmentRoute({ assessmentId });

  // A window closing between the layout's read and this one.
  if (detail.followUp === null) redirect(assessmentRoute);
  const { followUp } = detail;
  const closesAt =
    followUp.status === AssessmentFollowUpStatus.InProgress
      ? followUp.expiresAt
      : followUp.dueAt;

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 py-12">
      <Link
        href={assessmentRoute}
        className="text-muted-foreground hover:text-foreground flex w-fit cursor-pointer items-center gap-1.5 text-sm"
      >
        <ArrowLeft className="size-4" />
        Back to assessment
      </Link>
      <div className="flex flex-col gap-2">
        <h1 className="text-xl font-semibold">Recorded follow-up</h1>
        <p className="text-muted-foreground text-sm">
          {detail.workspaceName} · {detail.briefTitle}
        </p>
      </div>
      <p className="text-sm text-pretty">
        {pluralize(followUp.questionCount, "question")}, about{" "}
        {followUp.totalSuggestedMinutes} minutes, answered in one take.{" "}
        {followUp.status === AssessmentFollowUpStatus.InProgress
          ? "Finish"
          : "Begin"}{" "}
        before{" "}
        {formatDateTime({ value: closesAt, timeZone: detail.displayTimeZone })}.
      </p>
    </main>
  );
}
