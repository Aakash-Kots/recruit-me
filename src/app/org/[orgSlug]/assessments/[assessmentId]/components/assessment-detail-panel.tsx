import { Warning } from "@phosphor-icons/react/ssr";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AssessmentDetailBody } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-body";
import { AssessmentDetailBodySkeleton } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-body-skeleton";
import { AssessmentDetailHeader } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-header";
import { EvalInspector } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-inspector";
import { EvalReportPanel } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-report-panel";
import { EvalReportSkeleton } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-report-skeleton";
import { EvalRerunProvider } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-rerun-controls";
import { EvalReviewTourHost } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-review-tour-host";
import { EvalTileGrid } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-tile-grid";
import { SimulationAttemptBody } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/simulation-attempt-body";
import {
  ASSESSMENT_COLLECTED_STATUSES,
  ASSESSMENT_LIVE_STATUSES,
  ASSESSMENT_TERMINAL_STATUSES,
} from "@/lib/constants/assessments";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
} from "@/lib/enums/assessment-evals";
import { AssessmentRecordingKind } from "@/lib/enums/assessment-recordings";
import { AssessmentKind } from "@/lib/enums/assessments";
import { TourTarget } from "@/lib/enums/onboarding";
import { OrgSection } from "@/lib/enums/organizations";
import { StatusTone } from "@/lib/enums/status";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { findTourEval } from "@/lib/helpers/assessment-evals/find-tour-eval";
import { toCodeIssueTraces } from "@/lib/helpers/eval-incidents/steering-report";
import { resolveNextRefreshAt } from "@/lib/helpers/assessments/resolve-next-refresh-at";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import { requireWorkspace } from "@/server/organizations";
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

// The assessment and its eval board are awaited so a missing one 404s and the
// eval tiles paint at once; each report streams into the inspector, which
// stands in for the page while open, and the answer board streams in below
// the tiles. A simulation shows only its recording until its call is transcribed.
/** Gates access, reads the assessment, and lays out its eval tiles above the answer board. */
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

  const [detail, board] = await Promise.all([
    loadBusinessAssessment(scope),
    loadAssessmentEvals(scope),
  ]).catch((error: unknown) => {
    if (error instanceof AssessmentNotFoundError) notFound();
    throw error;
  });

  const isManager = ORGANIZATION_MANAGER_ROLES.includes(workspace.role);
  const isTerminal = ASSESSMENT_TERMINAL_STATUSES.includes(detail.status);
  const isAwaitingWork = ASSESSMENT_LIVE_STATUSES.includes(detail.status);
  const serverNow = new Date();
  // Before the start there is no clock to measure against, so nothing is read.
  const isRecordingStarted =
    detail.isRecordingRequired && detail.milestones.startedAt !== null;
  const isFollowUpStarted = detail.followUp?.startedAt != null;
  // Work that was never collected has nothing an eval could judge, so it shows no tiles.
  const isCollected = ASSESSMENT_COLLECTED_STATUSES.includes(detail.status);
  const tourEval = isCollected ? findTourEval(board.evals) : null;
  const steeringView =
    board.evals.find((view) => view.eval === AssessmentEval.Steering) ?? null;
  const issueTraces = toCodeIssueTraces(steeringView);
  const recordingPromise = isRecordingStarted
    ? loadAssessmentRecording({
        ...scope,
        kind: AssessmentRecordingKind.WorkSession,
        now: serverNow,
      })
    : Promise.resolve(null);

  return (
    <EvalRerunProvider
      organizationId={workspace.organizationId}
      assessmentId={assessmentId}
    >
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
      <EvalInspector
        panels={
          isCollected
            ? board.evals.map((view) => ({
                eval: view.eval,
                label: view.label,
                level:
                  view.calibrationLevels?.level ??
                  (view.run?.status === AssessmentEvalRunStatus.Completed
                    ? view.run.level
                    : null),
                isCalibrationOnly: view.calibrationLevels !== null,
                content: (
                  <Suspense fallback={<EvalReportSkeleton eval={view.eval} />}>
                    <EvalReportPanel
                      detail={detail}
                      view={view}
                      isManager={isManager}
                      issueTraces={issueTraces}
                    />
                  </Suspense>
                ),
              }))
            : []
        }
        overview={
          <div
            data-tour={TourTarget.AssessmentOverview}
            className="flex w-full flex-col gap-6"
          >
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
            {detail.kind === AssessmentKind.Simulation ? (
              <Suspense fallback={<AssessmentDetailBodySkeleton />}>
                <SimulationAttemptBody
                  organizationId={workspace.organizationId}
                  detail={detail}
                  recordingPromise={recordingPromise}
                />
              </Suspense>
            ) : null}
            {detail.kind === AssessmentKind.Code &&
            (isAwaitingWork || isCollected) ? (
              <EvalTileGrid
                evals={board.evals}
                isManager={isManager}
                isAwaitingWork={isAwaitingWork}
                tourEval={tourEval}
              />
            ) : null}
            {detail.kind === AssessmentKind.Code ? (
              <Suspense fallback={<AssessmentDetailBodySkeleton />}>
                <AssessmentDetailBody
                  organizationId={workspace.organizationId}
                  detail={detail}
                  codeRun={
                    board.evals.find(
                      (view) => view.eval === AssessmentEval.Code,
                    )?.run ?? null
                  }
                  incidents={
                    steeringView?.run?.status ===
                    AssessmentEvalRunStatus.Completed
                      ? steeringView.run.incidents
                      : []
                  }
                  dashboardPromise={loadBusinessAssessmentDashboard(scope)}
                  pullRequestsPromise={listAssessmentPullRequestViews(scope)}
                  recordingPromise={recordingPromise}
                  countedCommitsPromise={
                    isRecordingStarted
                      ? listCountedCommits(scope)
                      : Promise.resolve([])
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
                />
              </Suspense>
            ) : null}
          </div>
        }
      />
      {tourEval === null ? null : (
        <EvalReviewTourHost userId={workspace.userId} />
      )}
    </EvalRerunProvider>
  );
}
