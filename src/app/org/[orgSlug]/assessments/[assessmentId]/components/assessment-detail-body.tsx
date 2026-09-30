import { Path } from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";
import { AssessmentAnswerCardReveal } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-answer-card-reveal";
import {
  AssessmentDeliveredCard,
  AssessmentDeliveredDetail,
} from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-delivered-section";
import { AssessmentFollowUpDetail } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-follow-up-detail";
import { AssessmentFollowUpCard } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-follow-up-section";
import { AssessmentRecordingDetail } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-recording-detail";
import { AssessmentRecordingCard } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-recording-section";
import { AssessmentSectionSheet } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-section-sheet";
import {
  AssessmentWorkingWithAiCard,
  AssessmentWorkingWithAiDetail,
} from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-working-with-ai-section";
import { ASSESSMENT_LIVE_STATUSES } from "@/lib/constants/assessments";
import { RECORDING_MARKER_KIND_LABELS } from "@/lib/constants/assessment-recordings";
import {
  AssessmentRecordingKind,
  RecordingMarkerKind,
} from "@/lib/enums/assessment-recordings";
import {
  AssessmentAnswerCardVariant,
  AssessmentDetailSection,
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
import { clipActivitySnippet } from "@/lib/helpers/workbench/clip-activity-snippet";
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
import type { AvailableWorkbenchDisclosure } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentDetailBodyProps = {
  organizationId: string;
  detail: AssessmentBusinessDetail;
  dashboardPromise: Promise<AssessmentDashboard>;
  pullRequestsPromise: Promise<AssessmentPullRequestView[]>;
  recordingPromise: Promise<AssessmentRecordingPlayback | null>;
  countedCommitsPromise: Promise<RecordingCommitView[]>;
  followUpReviewPromise: Promise<FollowUpReview | null>;
  followUpRecordingPromise: Promise<AssessmentRecordingPlayback | null>;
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

/** One answer card on the board, with the detail its sheet opens onto, if any. */
type AnswerBoardEntry = {
  section: Exclude<AssessmentDetailSection, AssessmentDetailSection.Evals>;
  card: ReactNode;
  detail: ReactNode | null;
  /** The card has nothing to show yet, or never will, so it sits in a slim row below the rest. */
  isPending: boolean;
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
    isPending: reading.variant === AssessmentAnswerCardVariant.Pending,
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
    isPending: reading.variant === AssessmentAnswerCardVariant.Pending,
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
/* Component */
// /////////////////////////////////////////////

// Every read resolves before anything renders, so the cards and their sheets
// answer from the same snapshot.
/** The answer board below the eval tiles: what was delivered, how, and on camera, each opening a sheet. */
export async function AssessmentDetailBody({
  organizationId,
  detail,
  dashboardPromise,
  pullRequestsPromise,
  recordingPromise,
  countedCommitsPromise,
  followUpReviewPromise,
  followUpRecordingPromise,
}: AssessmentDetailBodyProps) {
  const [
    dashboard,
    pullRequests,
    recording,
    countedCommits,
    followUpReview,
    followUpRecording,
  ] = await Promise.all([
    dashboardPromise,
    pullRequestsPromise,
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
      isPending: false,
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
            isPending: agentWorkbench === null,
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
  // Pending cards leave the grid, so a card with nothing to say never stretches
  // to the height of the full card beside it.
  const contentEntries = entries.filter((entry) => !entry.isPending);
  const pendingEntries = entries.filter((entry) => entry.isPending);

  return (
    <section
      aria-labelledby="assessment-attempt-heading"
      className="flex flex-col gap-3"
    >
      <h2
        id="assessment-attempt-heading"
        className="flex items-center gap-2 text-sm font-medium"
      >
        <Path aria-hidden className="text-muted-foreground size-4 shrink-0" />
        The attempt
      </h2>
      <div className="grid gap-3 lg:grid-cols-2">
        {contentEntries.map((entry, position) => (
          <AssessmentAnswerCardReveal
            key={entry.section}
            position={position}
            isFullWidth={
              position === contentEntries.length - 1 &&
              contentEntries.length % 2 === 1
            }
          >
            {entry.card}
          </AssessmentAnswerCardReveal>
        ))}
      </div>
      {pendingEntries.length === 0 ? null : (
        <div className="grid gap-2 lg:grid-cols-2">
          {pendingEntries.map((entry, position) => (
            <AssessmentAnswerCardReveal
              key={entry.section}
              position={contentEntries.length + position}
              isFullWidth={false}
            >
              {entry.card}
            </AssessmentAnswerCardReveal>
          ))}
        </div>
      )}
      <AssessmentSectionSheet
        panels={entries.flatMap((entry) =>
          entry.detail === null
            ? []
            : [{ section: entry.section, content: entry.detail }],
        )}
      />
    </section>
  );
}
