import { Warning } from "@phosphor-icons/react/ssr";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AssessmentDetailBody } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-body";
import { AssessmentDetailBodySkeleton } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-body-skeleton";
import { AssessmentDetailHeader } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-header";
import { ASSESSMENT_TERMINAL_STATUSES } from "@/lib/constants/assessments";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { AssessmentRecordingKind } from "@/lib/enums/assessment-recordings";
import { OrgSection } from "@/lib/enums/organizations";
import { StatusTone } from "@/lib/enums/status";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { resolveNextRefreshAt } from "@/lib/helpers/assessments/resolve-next-refresh-at";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import { requireWorkspace } from "@/server/organizations";
import { loadRoleAssessment } from "@/server/services/roles/load-role-assessment";
import { loadAssessmentEvals } from "@/server/services/assessment-evals/load-assessment-evals";
import { loadBusinessAssessmentDashboard } from "@/server/services/assessment-activity/load-assessment-dashboard";
import { listCountedCommits } from "@/server/services/assessment-activity/list-counted-commits";
import { listAssessmentPullRequestViews } from "@/server/services/assessment-activity/list-pull-requests";
import { loadFollowUpReview } from "@/server/services/assessment-follow-ups/load-follow-up-review";
import { loadAssessmentRecording } from "@/server/services/assessment-recordings/load-assessment-recording";
import { loadBusinessAssessment } from "@/server/services/assessments/load-assessment";
import { AlertBanner } from "@/shared-components/alert-banner";
import { BreadcrumbTrailSetter } from "@/shared-components/breadcrumb-trail-setter";
import { RefreshAtInstant } from "@/shared-components/refresh-at-instant";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentDetailPanelProps = {
  orgSlug: string;
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The assessment itself is awaited so a missing one 404s and the header paints
// at once; everything else streams in behind a single skeleton.
/** Gates access, reads the assessment, and lays out its analytics page. */
export async function AssessmentDetailPanel({
  orgSlug,
  assessmentId,
}: AssessmentDetailPanelProps) {
  const workspace = await requireWorkspace(orgSlug);
  const scope = {
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
    assessmentId,
  };

  const detail = await loadBusinessAssessment(scope).catch((error: unknown) => {
    if (error instanceof AssessmentNotFoundError) notFound();
    throw error;
  });

  const isManager = ORGANIZATION_MANAGER_ROLES.includes(workspace.role);
  const isTerminal = ASSESSMENT_TERMINAL_STATUSES.includes(detail.status);
  const serverNow = new Date();
  // Before the start there is no clock to measure against, so nothing is read.
  const isRecordingStarted =
    detail.isRecordingRequired && detail.milestones.startedAt !== null;
  const isFollowUpStarted = detail.followUp?.startedAt != null;

  return (
    <div className="flex w-full flex-col gap-6">
      <RefreshAtInstant
        instant={resolveNextRefreshAt({ assessment: detail, now: serverNow })}
        serverNow={serverNow}
      />
      <BreadcrumbTrailSetter
        items={[
          {
            label: "Assessments",
            href: buildOrgRoute({
              slug: orgSlug,
              section: OrgSection.Assessments,
            }),
          },
          { label: detail.candidateName, href: null },
        ]}
      />
      <AssessmentDetailHeader
        orgSlug={orgSlug}
        organizationId={workspace.organizationId}
        detail={detail}
        isManager={isManager}
        canCancel={isManager && !isTerminal}
      />
      {detail.provisioningError === null ? null : (
        <AlertBanner tone={StatusTone.Red} icon={Warning}>
          Provisioning failed: {detail.provisioningError}
        </AlertBanner>
      )}
      <Suspense fallback={<AssessmentDetailBodySkeleton />}>
        <AssessmentDetailBody
          orgSlug={orgSlug}
          organizationId={workspace.organizationId}
          detail={detail}
          dashboardPromise={loadBusinessAssessmentDashboard(scope)}
          pullRequestsPromise={listAssessmentPullRequestViews(scope)}
          roleAssessmentPromise={loadRoleAssessment({
            organizationId: workspace.organizationId,
            actorUserId: workspace.userId,
            roleAssessmentId: detail.roleAssessmentId,
          })}
          evalsPromise={loadAssessmentEvals(scope)}
          recordingPromise={
            isRecordingStarted
              ? loadAssessmentRecording({
                  ...scope,
                  kind: AssessmentRecordingKind.WorkSession,
                  now: serverNow,
                })
              : Promise.resolve(null)
          }
          countedCommitsPromise={
            isRecordingStarted ? listCountedCommits(scope) : Promise.resolve([])
          }
          followUpReviewPromise={
            isFollowUpStarted
              ? loadFollowUpReview({ ...scope, now: serverNow })
              : Promise.resolve(null)
          }
          followUpRecordingPromise={
            isFollowUpStarted
              ? loadAssessmentRecording({
                  ...scope,
                  kind: AssessmentRecordingKind.FollowUp,
                  now: serverNow,
                })
              : Promise.resolve(null)
          }
          isManager={isManager}
        />
      </Suspense>
    </div>
  );
}
