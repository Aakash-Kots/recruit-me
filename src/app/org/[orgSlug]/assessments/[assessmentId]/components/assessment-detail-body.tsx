import { Path } from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";
import { AssessmentAnswerCardReveal } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-answer-card-reveal";
import {
  AssessmentDeliveredCard,
  AssessmentDeliveredDetail,
} from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-delivered-section";
import { AssessmentFollowUpDetail } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-follow-up-detail";
import { AssessmentFollowUpCard } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-follow-up-section";
import { AssessmentOutcomesCard } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-outcomes-section";
import { AssessmentOutcomesSheet } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-outcomes-sheet";
import { AssessmentRecordingDetail } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-recording-detail";
import { AssessmentRecordingCard } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-recording-section";
import { AssessmentSectionSheet } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-section-sheet";
import {
  AssessmentWorkingWithAiCard,
  AssessmentWorkingWithAiDetail,
} from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-working-with-ai-section";
import { ASSESSMENT_LIVE_STATUSES } from "@/lib/constants/assessments";
import { RECORDING_MARKER_KIND_LABELS } from "@/lib/constants/assessment-recordings";
import { RecordingMarkerKind } from "@/lib/enums/assessment-recordings";
import {
  AssessmentAnswerCardVariant,
  AssessmentDetailSection,
  AssessmentDisclosureVersion,
} from "@/lib/enums/assessments";
import { WorkingWithAiKind } from "@/lib/enums/capture-query";
import { describeFollowUp } from "@/lib/helpers/assessment-follow-ups/describe-follow-up";
import { buildRecordingMarkers } from "@/lib/helpers/assessment-recordings/build-recording-markers";
import { readWorkSessionRecording } from "@/lib/helpers/assessment-recordings/read-work-session-recording";
import { buildAssessmentTimeWindow } from "@/lib/helpers/assessments/build-assessment-time-window";
import { describeDelivery } from "@/lib/helpers/assessments/describe-delivery";
import { describeOutcomes } from "@/lib/helpers/assessments/describe-outcomes";
import { isInstrumentedEnvironment } from "@/lib/helpers/assessments/is-instrumented-environment";
import { listAssessmentDetailSections } from "@/lib/helpers/assessments/list-assessment-detail-sections";
import { clipActivitySnippet } from "@/lib/helpers/workbench/clip-activity-snippet";
import type { AssessmentEvalRunView } from "@/lib/types/assessment-evals";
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
import type { WorkingWithAiPrompt } from "@/lib/types/capture-query";
import type { EvalIncidentView } from "@/lib/types/eval-incidents";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentDetailBodyProps = {
  organizationId: string;
  detail: AssessmentBusinessDetail;
  /** The Code eval's run, whose criteria verdicts fill the Outcomes card; null when none was queued. */
  codeRun: AssessmentEvalRunView | null;
  /** Steering's incidents, which mark the recording; empty until it completes. */
  incidents: readonly EvalIncidentView[];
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
  prompts: readonly WorkingWithAiPrompt[];
  incidents: readonly EvalIncidentView[];
  now: Date;
};

type OutcomesEntryInput = {
  detail: AssessmentBusinessDetail;
  codeRun: AssessmentEvalRunView | null;
  isStillWorking: boolean;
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
  prompts,
  incidents,
  now,
}: RecordingEntryInput): AnswerBoardEntry {
  const { gaps, reading } = readWorkSessionRecording({
    status: detail.status,
    startedAt: detail.milestones.startedAt,
    submittedAt: detail.milestones.submittedAt,
    recording,
    now,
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
            prompts,
            incidents,
            clockWindow: recording.clockWindow,
          })}
          gaps={gaps}
          displayTimeZone={detail.displayTimeZone}
        />
      ),
  };
}

// Only a graded review opens a sheet: every other state is one line, which the
// card already says in full.
function buildOutcomesEntry({
  detail,
  codeRun,
  isStillWorking,
}: OutcomesEntryInput): AnswerBoardEntry {
  const reading = describeOutcomes({
    successCriteria: detail.successCriteria,
    codeRun,
    isStillWorking,
  });

  return {
    section: AssessmentDetailSection.Outcomes,
    isPending: reading.variant === AssessmentAnswerCardVariant.Pending,
    card: <AssessmentOutcomesCard reading={reading} />,
    detail:
      reading.variant === AssessmentAnswerCardVariant.Pending ? null : (
        <AssessmentOutcomesSheet rows={reading.rows} />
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
            outcome: null,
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
/** The answer board below the eval tiles: what it met, what was delivered, how, and on camera, each opening a sheet. */
export async function AssessmentDetailBody({
  organizationId,
  detail,
  codeRun,
  incidents,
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
  const workingWithAi =
    dashboard.disclosureVersion === AssessmentDisclosureVersion.V1
      ? null
      : dashboard.workingWithAi;
  const availableWorkingWithAi =
    workingWithAi?.kind === WorkingWithAiKind.Available ? workingWithAi : null;
  const isStillWorking = ASSESSMENT_LIVE_STATUSES.includes(detail.status);
  // A pinned follow-up holds its card while the attempt runs, saying it opens
  // at submission; one never opened by the end has nothing left to say.
  const sections = listAssessmentDetailSections({
    workingWithAi: availableWorkingWithAi,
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
  const agentWorkingWithAi = sections.includes(
    AssessmentDetailSection.WorkingWithAi,
  )
    ? availableWorkingWithAi
    : null;
  // Instrumented work always has a process to tell, so its cards hold their
  // place as pending until activity lands; local work never captures one.
  const showsProcess =
    agentWorkingWithAi !== null ||
    isInstrumentedEnvironment(detail.environment);
  const entries: AnswerBoardEntry[] = [
    buildOutcomesEntry({ detail, codeRun, isStillWorking }),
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
            isPending: agentWorkingWithAi === null,
            card: (
              <AssessmentWorkingWithAiCard
                workingWithAi={
                  agentWorkingWithAi ??
                  (availableWorkingWithAi === null ? workingWithAi : null)
                }
                isStillWorking={isStillWorking}
                now={now}
              />
            ),
            detail:
              agentWorkingWithAi === null ? null : (
                <AssessmentWorkingWithAiDetail
                  workingWithAi={agentWorkingWithAi}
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
            prompts: availableWorkingWithAi?.prompts ?? [],
            incidents,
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
