import type { ReactNode } from "react";
import { AssessmentAnswerCardReveal } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-answer-card-reveal";
import {
  AssessmentApproachCard,
  AssessmentApproachDetail,
} from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-approach-section";
import {
  AssessmentDeliveredCard,
  AssessmentDeliveredDetail,
} from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-delivered-section";
import { AssessmentEvidenceTabs } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-evidence-tabs";
import {
  AssessmentReviewCard,
  AssessmentReviewDetail,
} from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-review-section";
import { AssessmentSectionSheet } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-section-sheet";
import {
  AssessmentWorkingWithAiCard,
  AssessmentWorkingWithAiDetail,
} from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-working-with-ai-section";
import {
  ASSESSMENT_EVIDENCE_SECTION_ID,
  ASSESSMENT_LIVE_STATUSES,
} from "@/lib/constants/assessments";
import {
  AssessmentDetailSection,
  AssessmentEvidenceTab,
  AssessmentView,
  DashboardAudience,
} from "@/lib/enums/assessments";
import { buildAssessmentTimeWindow } from "@/lib/helpers/assessments/build-assessment-time-window";
import { describeDelivery } from "@/lib/helpers/assessments/describe-delivery";
import { isInstrumentedEnvironment } from "@/lib/helpers/assessments/is-instrumented-environment";
import { listAssessmentDetailSections } from "@/lib/helpers/assessments/list-assessment-detail-sections";
import { pickAvailableWorkbench } from "@/lib/helpers/assessments/pick-available-workbench";
import { buildOrgAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import type {
  AssessmentBriefDetail,
  AssessmentBusinessDetail,
  AssessmentDashboard,
  AssessmentHumanReviewBoard,
  AssessmentPullRequestView,
  AssessmentSubmittedCommitView,
} from "@/lib/types/assessments";
import type { AvailableWorkbenchDisclosure } from "@/lib/types/workbench";
import { AssessmentMetricTiles } from "@/shared-components/assessment-metric-tiles";
import { MarkdownContent } from "@/shared-components/markdown-content";
import { WorkbenchCoverageNote } from "@/shared-components/workbench-coverage-note";
import { WorkbenchMetricsPanel } from "@/shared-components/workbench-metrics-panel";
import { WorkbenchPromptTimeline } from "@/shared-components/workbench-prompt-timeline";
import { WorkbenchTerminalCommandLog } from "@/shared-components/workbench-terminal-command-log";
import { WorkbenchTranscriptViewer } from "@/shared-components/workbench-transcript-viewer";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentDetailBodyProps = {
  orgSlug: string;
  organizationId: string;
  detail: AssessmentBusinessDetail;
  dashboardPromise: Promise<AssessmentDashboard>;
  pullRequestsPromise: Promise<AssessmentPullRequestView[]>;
  boardPromise: Promise<AssessmentHumanReviewBoard>;
  briefPromise: Promise<AssessmentBriefDetail>;
};

type EvidenceSectionProps = {
  orgSlug: string;
  organizationId: string;
  detail: AssessmentBusinessDetail;
  dashboard: AssessmentDashboard;
  workbench: AvailableWorkbenchDisclosure | null;
  brief: AssessmentBriefDetail;
};

/** One answer card on the board, with the detail its sheet opens onto, if any. */
type AnswerBoardEntry = {
  section: AssessmentDetailSection;
  card: ReactNode;
  detail: ReactNode | null;
};

type BriefPanelProps = {
  issuedVersion: number;
  brief: AssessmentBriefDetail;
};

type SignalsPanelProps = {
  dashboard: AssessmentDashboard;
  workbench: AvailableWorkbenchDisclosure | null;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Only the rubric is stored per version, so a brief edited after issue shows its
// current prose; the note says so rather than letting it pass as what was sent.
function BriefPanel({ issuedVersion, brief }: BriefPanelProps) {
  return (
    <div className="flex flex-col gap-3">
      {brief.brief.version === issuedVersion ? null : (
        <p className="text-muted-foreground text-xs">
          Issued at v{issuedVersion}; this is the current text, v
          {brief.brief.version}.
        </p>
      )}
      <div className="max-w-prose">
        <MarkdownContent content={brief.body} />
      </div>
    </div>
  );
}

function SignalsPanel({ dashboard, workbench }: SignalsPanelProps) {
  return (
    <>
      {workbench === null ? null : (
        <div className="flex flex-col gap-3">
          <h3 className="text-muted-foreground text-xs">Workbench</h3>
          <WorkbenchMetricsPanel metrics={workbench.metrics} />
          <WorkbenchCoverageNote coverage={workbench.coverage} />
        </div>
      )}
      <div className="flex flex-col gap-3">
        <h3 className="text-muted-foreground text-xs">Repository</h3>
        <AssessmentMetricTiles metrics={dashboard.metrics} />
      </div>
    </>
  );
}

// Each tab appears only when its source has something in it, so a V1 or
// untouched assessment shows the brief and the repository numbers alone.
function EvidenceSection({
  orgSlug,
  organizationId,
  detail,
  dashboard,
  workbench,
  brief,
}: EvidenceSectionProps) {
  const workbenchPanels =
    workbench === null
      ? []
      : [
          workbench.sessions.length === 0
            ? null
            : {
                tab: AssessmentEvidenceTab.Transcripts,
                count: workbench.sessions.length,
                content: (
                  <WorkbenchTranscriptViewer
                    audience={DashboardAudience.Business}
                    organizationId={organizationId}
                    assessmentId={detail.id}
                    sessions={workbench.sessions}
                  />
                ),
              },
          workbench.prompts.length === 0
            ? null
            : {
                tab: AssessmentEvidenceTab.Prompts,
                count: workbench.prompts.length,
                content: (
                  <WorkbenchPromptTimeline prompts={workbench.prompts} />
                ),
              },
          workbench.metrics.terminalCommandCount === 0
            ? null
            : {
                tab: AssessmentEvidenceTab.Terminal,
                count: workbench.metrics.terminalCommandCount,
                content: (
                  <WorkbenchTerminalCommandLog
                    audience={DashboardAudience.Business}
                    organizationId={organizationId}
                    assessmentId={detail.id}
                  />
                ),
              },
        ].filter((panel) => panel !== null);

  return (
    <AssessmentEvidenceTabs
      panels={[
        ...workbenchPanels,
        {
          tab: AssessmentEvidenceTab.Brief,
          content: (
            <BriefPanel issuedVersion={detail.briefVersion} brief={brief} />
          ),
        },
        {
          tab: AssessmentEvidenceTab.Signals,
          content: <SignalsPanel dashboard={dashboard} workbench={workbench} />,
        },
      ]}
      eventsHref={
        isInstrumentedEnvironment(detail.environment)
          ? buildOrgAssessmentRoute({
              slug: orgSlug,
              assessmentId: detail.id,
              view: AssessmentView.Events,
            })
          : null
      }
    />
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Every read resolves before anything renders, so the cards, their sheets and the
// evidence below all answer from the same snapshot.
/** The detail page below its header: the answer board, then the raw evidence behind it. */
export async function AssessmentDetailBody({
  orgSlug,
  organizationId,
  detail,
  dashboardPromise,
  pullRequestsPromise,
  boardPromise,
  briefPromise,
}: AssessmentDetailBodyProps) {
  const [dashboard, pullRequests, board, brief] = await Promise.all([
    dashboardPromise,
    pullRequestsPromise,
    boardPromise,
    briefPromise,
  ]);
  const now = new Date();
  const workbench = pickAvailableWorkbench(dashboard);
  const sections = listAssessmentDetailSections({
    status: detail.status,
    workbench,
  });
  // Drafts are left out, as they are from every pull request count.
  const timeWindow = buildAssessmentTimeWindow({
    assessment: {
      status: detail.status,
      format: detail.format,
      milestones: detail.milestones,
      dueAt: detail.dueAt,
      invitationExpiresAt: detail.invitation?.expiresAt ?? null,
    },
    pullRequestOpenedAts: pullRequests
      .filter((pullRequest) => !pullRequest.isDraft)
      .map((pullRequest) => pullRequest.openedAt),
    now,
  });
  const submittedCommit: AssessmentSubmittedCommitView | null =
    detail.repository === null || detail.submissionHeadSha === null
      ? null
      : {
          sha: detail.submissionHeadSha,
          htmlUrl: `${detail.repository.htmlUrl}/commit/${detail.submissionHeadSha}`,
        };
  const isStillWorking = ASSESSMENT_LIVE_STATUSES.includes(detail.status);
  const agentWorkbench = sections.includes(
    AssessmentDetailSection.WorkingWithAi,
  )
    ? workbench
    : null;
  const reasoning = agentWorkbench?.reasoning ?? null;
  // Instrumented work always has a process to tell, so its cards hold their
  // place as pending until activity lands; local work never captures one.
  const showsProcess =
    agentWorkbench !== null || isInstrumentedEnvironment(detail.environment);
  const entries: AnswerBoardEntry[] = [
    {
      section: AssessmentDetailSection.Delivered,
      card: (
        <AssessmentDeliveredCard
          delivery={describeDelivery({
            status: detail.status,
            format: detail.format,
            collectionReason: detail.collectionReason,
            timeWindow,
            submittedCommit,
            isEmptySubmission: detail.isEmptySubmission,
          })}
          timeWindow={timeWindow}
          displayTimeZone={detail.displayTimeZone}
        />
      ),
      detail: (
        <AssessmentDeliveredDetail
          detail={detail}
          submittedCommit={submittedCommit}
          pullRequests={pullRequests}
          metrics={dashboard.metrics}
        />
      ),
    },
    ...(showsProcess
      ? [
          {
            section: AssessmentDetailSection.Approach,
            card: (
              <AssessmentApproachCard
                reasoning={reasoning}
                isStillWorking={isStillWorking}
              />
            ),
            detail:
              reasoning === null || reasoning.nodes.length === 0 ? null : (
                <AssessmentApproachDetail reasoning={reasoning} />
              ),
          },
          {
            section: AssessmentDetailSection.WorkingWithAi,
            card: (
              <AssessmentWorkingWithAiCard
                workbench={agentWorkbench}
                isStillWorking={isStillWorking}
              />
            ),
            detail:
              agentWorkbench === null ? null : (
                <AssessmentWorkingWithAiDetail
                  workbench={agentWorkbench}
                  isStillWorking={isStillWorking}
                />
              ),
          },
        ]
      : []),
    ...(sections.includes(AssessmentDetailSection.Review) || isStillWorking
      ? [
          {
            section: AssessmentDetailSection.Review,
            card: <AssessmentReviewCard status={detail.status} board={board} />,
            detail: isStillWorking ? null : (
              <AssessmentReviewDetail
                organizationId={organizationId}
                detail={detail}
                board={board}
              />
            ),
          },
        ]
      : []),
  ];
  return (
    <div className="flex flex-col gap-10">
      <div className="grid gap-4 lg:grid-cols-2">
        {entries.map((entry, position) => (
          <AssessmentAnswerCardReveal key={entry.section} position={position}>
            {entry.card}
          </AssessmentAnswerCardReveal>
        ))}
      </div>
      <section
        id={ASSESSMENT_EVIDENCE_SECTION_ID}
        aria-labelledby={`${ASSESSMENT_EVIDENCE_SECTION_ID}-heading`}
        className="flex scroll-mt-20 flex-col gap-4"
      >
        <div className="flex flex-col gap-1">
          <h2
            id={`${ASSESSMENT_EVIDENCE_SECTION_ID}-heading`}
            className="text-base font-semibold"
          >
            Evidence
          </h2>
          <p className="text-muted-foreground text-sm text-pretty">
            The raw record behind the cards, one source per tab.
          </p>
        </div>
        <EvidenceSection
          orgSlug={orgSlug}
          organizationId={organizationId}
          detail={detail}
          dashboard={dashboard}
          workbench={workbench}
          brief={brief}
        />
      </section>
      <AssessmentSectionSheet
        panels={entries.flatMap((entry) =>
          entry.detail === null
            ? []
            : [{ section: entry.section, content: entry.detail }],
        )}
      />
    </div>
  );
}
