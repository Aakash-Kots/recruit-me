import type { ReactNode } from "react";
import { AssessmentAnswerCardReveal } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-answer-card-reveal";
import {
  AssessmentDeliveredCard,
  AssessmentDeliveredDetail,
} from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-delivered-section";
import { AssessmentEvalBand } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-eval-band";
import { AssessmentEvalDetail } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-eval-detail";
import { AssessmentFollowUpDetail } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-follow-up-detail";
import { AssessmentFollowUpCard } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-follow-up-section";
import { EvalRerunProvider } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-rerun-controls";
import { QueueableEval } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/queueable-eval";
import { AssessmentRecordingDetail } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-recording-detail";
import { AssessmentRecordingCard } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-recording-section";
import { AssessmentEvidenceTabs } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-evidence-tabs";
import { AssessmentSectionSheet } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-section-sheet";
import {
  AssessmentWorkingWithAiCard,
  AssessmentWorkingWithAiDetail,
} from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-working-with-ai-section";
import {
  ASSESSMENT_EVIDENCE_SECTION_ID,
  ASSESSMENT_LIVE_STATUSES,
} from "@/lib/constants/assessments";
import { RECORDING_MARKER_KIND_LABELS } from "@/lib/constants/assessment-recordings";
import {
  AssessmentRecordingKind,
  RecordingMarkerKind,
} from "@/lib/enums/assessment-recordings";
import {
  AssessmentAnswerCardVariant,
  AssessmentDetailSection,
  AssessmentEvidenceTab,
  AssessmentView,
  DashboardAudience,
} from "@/lib/enums/assessments";
import { describeFollowUp } from "@/lib/helpers/assessment-follow-ups/describe-follow-up";
import { buildRecordingMarkers } from "@/lib/helpers/assessment-recordings/build-recording-markers";
import { describeRecordingCoverage } from "@/lib/helpers/assessment-recordings/describe-recording-coverage";
import { isRecordingUploadWindowOpen } from "@/lib/helpers/assessment-recordings/is-recording-upload-window-open";
import { listRecordingGaps } from "@/lib/helpers/assessment-recordings/list-recording-gaps";
import { buildAssessmentTimeWindow } from "@/lib/helpers/assessments/build-assessment-time-window";
import { describeDelivery } from "@/lib/helpers/assessments/describe-delivery";
import { isInstrumentedEnvironment } from "@/lib/helpers/assessments/is-instrumented-environment";
import { listAssessmentDetailSections } from "@/lib/helpers/assessments/list-assessment-detail-sections";
import { pickAvailableWorkbench } from "@/lib/helpers/assessments/pick-available-workbench";
import { buildOrgAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import { clipActivitySnippet } from "@/lib/helpers/workbench/clip-activity-snippet";
import type { AssessmentEvalBoard } from "@/lib/types/assessment-evals";
import type { FollowUpReview } from "@/lib/types/assessment-follow-ups";
import type {
  AssessmentRecordingPlayback,
  RecordingCommitView,
} from "@/lib/types/assessment-recordings";
import type {
  AssessmentBusinessDetail,
  AssessmentDashboard,
  AssessmentPullRequestView,
  AssessmentSubmittedCommitView,
} from "@/lib/types/assessments";
import type { RoleAssessmentDetail } from "@/lib/types/roles";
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
  roleAssessmentPromise: Promise<RoleAssessmentDetail>;
  evalsPromise: Promise<AssessmentEvalBoard>;
  recordingPromise: Promise<AssessmentRecordingPlayback | null>;
  countedCommitsPromise: Promise<RecordingCommitView[]>;
  followUpReviewPromise: Promise<FollowUpReview | null>;
  followUpRecordingPromise: Promise<AssessmentRecordingPlayback | null>;
  isManager: boolean;
};

type RecordingEntryInput = {
  organizationId: string;
  detail: AssessmentBusinessDetail;
  recording: AssessmentRecordingPlayback | null;
  countedCommits: readonly RecordingCommitView[];
  workbench: AvailableWorkbenchDisclosure | null;
  now: Date;
};

type FollowUpEntryInput = {
  organizationId: string;
  detail: AssessmentBusinessDetail;
  review: FollowUpReview | null;
  recording: AssessmentRecordingPlayback | null;
  now: Date;
};

type EvidenceSectionProps = {
  orgSlug: string;
  organizationId: string;
  detail: AssessmentBusinessDetail;
  dashboard: AssessmentDashboard;
  workbench: AvailableWorkbenchDisclosure | null;
  roleAssessment: RoleAssessmentDetail;
};

/** One answer card on the board, with the detail its sheet opens onto, if any. */
type AnswerBoardEntry = {
  section: Exclude<AssessmentDetailSection, AssessmentDetailSection.Evals>;
  card: ReactNode;
  detail: ReactNode | null;
};

type BriefPanelProps = {
  issuedVersion: number;
  roleAssessment: RoleAssessmentDetail;
};

type SignalsPanelProps = {
  dashboard: AssessmentDashboard;
  workbench: AvailableWorkbenchDisclosure | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A card still waiting has nothing to replay, so only a recording with some
// footage, or the stamp its deleted footage left, opens a sheet.
function buildRecordingEntry({
  organizationId,
  detail,
  recording,
  countedCommits,
  workbench,
  now,
}: RecordingEntryInput): AnswerBoardEntry {
  const isUploadWindowOpen = isRecordingUploadWindowOpen({
    kind: AssessmentRecordingKind.WorkSession,
    assessmentStatus: detail.status,
    submittedAt: detail.milestones.submittedAt,
    now,
  });
  const gaps =
    recording === null
      ? []
      : (recording.stamp?.gaps ??
        listRecordingGaps({
          gaps: recording.coverage.gaps,
          takes: recording.takes,
          clockWindow: recording.clockWindow,
          isUploadWindowOpen,
        }));
  const reading = describeRecordingCoverage({
    status: detail.status,
    startedAt: detail.milestones.startedAt,
    playback: recording,
    gaps,
    isUploadWindowOpen,
  });

  return {
    section: AssessmentDetailSection.Recording,
    card: (
      <AssessmentRecordingCard
        reading={reading}
        gaps={gaps}
        displayTimeZone={detail.displayTimeZone}
      />
    ),
    detail:
      recording === null ||
      reading.variant === AssessmentAnswerCardVariant.Pending ? null : (
        <AssessmentRecordingDetail
          organizationId={organizationId}
          assessmentId={detail.id}
          playback={recording}
          reading={reading}
          markers={buildRecordingMarkers({
            commits: countedCommits,
            prompts: workbench?.prompts ?? [],
            clockWindow: recording.clockWindow,
          })}
          gaps={gaps}
          displayTimeZone={detail.displayTimeZone}
        />
      ),
  };
}

// A follow-up opens a sheet only once its take has begun: before then there is
// nothing to replay, and the card alone says what it waits on.
function buildFollowUpEntry({
  organizationId,
  detail,
  review,
  recording,
  now,
}: FollowUpEntryInput): AnswerBoardEntry {
  const reading = describeFollowUp({
    pinnedFollowUp: detail.pinnedFollowUp,
    followUp: detail.followUp,
    chapters: review?.chapters ?? [],
    displayTimeZone: detail.displayTimeZone,
    now,
  });

  return {
    section: AssessmentDetailSection.FollowUp,
    card: (
      <AssessmentFollowUpCard
        reading={reading}
        displayTimeZone={detail.displayTimeZone}
      />
    ),
    detail:
      review === null ||
      recording === null ||
      reading.variant === AssessmentAnswerCardVariant.Pending ? null : (
        <AssessmentFollowUpDetail
          organizationId={organizationId}
          assessmentId={detail.id}
          playback={recording}
          review={review}
          markers={reading.reachedChapters.map((chapter) => ({
            kind: RecordingMarkerKind.Question,
            at: chapter.startedAt,
            label: `${RECORDING_MARKER_KIND_LABELS[RecordingMarkerKind.Question]} ${chapter.position} · ${clipActivitySnippet(chapter.prompt)}`,
          }))}
        />
      ),
  };
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Only the current text of an assessment is stored, so one edited after issue shows
// its current prose; the note says so rather than letting it pass as what was sent.
function BriefPanel({ issuedVersion, roleAssessment }: BriefPanelProps) {
  return (
    <div className="flex flex-col gap-3">
      {roleAssessment.roleAssessment.version === issuedVersion ? null : (
        <p className="text-muted-foreground text-xs">
          Issued at v{issuedVersion}; this is the current text, v
          {roleAssessment.roleAssessment.version}.
        </p>
      )}
      <div className="max-w-prose">
        <MarkdownContent content={roleAssessment.body} />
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
  roleAssessment,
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
            <BriefPanel issuedVersion={detail.roleAssessmentVersion} roleAssessment={roleAssessment} />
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
  roleAssessmentPromise,
  evalsPromise,
  recordingPromise,
  countedCommitsPromise,
  followUpReviewPromise,
  followUpRecordingPromise,
  isManager,
}: AssessmentDetailBodyProps) {
  const [
    dashboard,
    pullRequests,
    roleAssessment,
    evalBoard,
    recording,
    countedCommits,
    followUpReview,
    followUpRecording,
  ] = await Promise.all([
    dashboardPromise,
    pullRequestsPromise,
    roleAssessmentPromise,
    evalsPromise,
    recordingPromise,
    countedCommitsPromise,
    followUpReviewPromise,
    followUpRecordingPromise,
  ]);
  const now = new Date();
  const workbench = pickAvailableWorkbench(dashboard);
  const isStillWorking = ASSESSMENT_LIVE_STATUSES.includes(detail.status);
  // A pinned follow-up holds its card while the attempt runs, saying it opens
  // at submission; one never opened by the end has nothing left to say.
  const sections = listAssessmentDetailSections({
    workbench,
    isRecordingRequired: detail.isRecordingRequired,
    hasFollowUp:
      detail.followUp !== null ||
      (detail.pinnedFollowUp !== null && isStillWorking),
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
  const agentWorkbench = sections.includes(
    AssessmentDetailSection.WorkingWithAi,
  )
    ? workbench
    : null;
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
      ? ([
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
        ] satisfies AnswerBoardEntry[])
      : []),
    ...(sections.includes(AssessmentDetailSection.Recording)
      ? [
          buildRecordingEntry({
            organizationId,
            detail,
            recording,
            countedCommits,
            workbench,
            now,
          }),
        ]
      : []),
    ...(sections.includes(AssessmentDetailSection.FollowUp)
      ? [
          buildFollowUpEntry({
            organizationId,
            detail,
            review: followUpReview,
            recording: followUpRecording,
            now,
          }),
        ]
      : []),
  ];
  return (
    <EvalRerunProvider organizationId={organizationId} assessmentId={detail.id}>
      <div className="flex flex-col gap-10">
        <AssessmentEvalBand
          status={detail.status}
          board={evalBoard}
          isManager={isManager}
        />
        <div className="grid gap-4 lg:grid-cols-2">
          {entries.map((entry, position) => (
            <AssessmentAnswerCardReveal
              key={entry.section}
              position={position}
              isFullWidth={
                position === entries.length - 1 && entries.length % 2 === 1
              }
            >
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
            roleAssessment={roleAssessment}
          />
        </section>
        <AssessmentSectionSheet
          panels={[
            ...entries.flatMap((entry) =>
              entry.detail === null
                ? []
                : [{ section: entry.section, content: entry.detail }],
            ),
            ...evalBoard.evals.map((view) => ({
              section: AssessmentDetailSection.Evals,
              eval: view.eval,
              content: (
                <QueueableEval
                  view={view}
                  isManager={isManager}
                  render={(shown) => (
                    <AssessmentEvalDetail
                      view={shown}
                      detail={detail}
                      isManager={isManager}
                    />
                  )}
                />
              ),
            })),
          ]}
        />
      </div>
    </EvalRerunProvider>
  );
}
