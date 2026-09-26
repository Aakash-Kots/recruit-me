import { ArrowRight } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import {
  ASSESSMENT_ENVIRONMENT_SHORT_LABELS,
  ASSESSMENT_HUMAN_REVIEW_MAX_SCORE,
  ASSESSMENT_STATUS_LABELS_BY_AUDIENCE,
  ASSESSMENT_TERMINAL_STATUSES,
} from "@/lib/constants/assessments";
import {
  AssessmentDisclosureVersion,
  AssessmentStatus,
  AssessmentTimeWindowKind,
  DashboardAudience,
} from "@/lib/enums/assessments";
import { WorkbenchDisclosureKind } from "@/lib/enums/workbench";
import { buildAssessmentTimeWindow } from "@/lib/helpers/assessments/build-assessment-time-window";
import { computeCriterionMeans } from "@/lib/helpers/assessments/compute-criterion-means";
import { cn } from "@/lib/helpers/common/cn";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { formatTimeDistance } from "@/lib/helpers/common/format-time-distance";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { buildOrgAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import type {
  AssessmentHumanReviewBoard,
  AssessmentMetrics,
  AssessmentPullRequestView,
  AssessmentSummary,
  AssessmentTimeWindow,
} from "@/lib/types/assessments";
import type { CandidateAssessmentReads } from "@/lib/types/candidates";
import { AssessmentStatusLabel } from "@/shared-components/assessment-status-label";
import { AssessmentTimeWindowBar } from "@/shared-components/assessment-time-window-bar";
import { ListBox, ListBoxFooter } from "@/shared-components/list-box";
import { ScoreBarList } from "@/shared-components/score-bar-list";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateCurrentAssessmentProps = {
  orgSlug: string;
  reads: CandidateAssessmentReads;
  pullRequestsPromise: Promise<AssessmentPullRequestView[]>;
  /** The role the assessment's lead sits in, or null when that lead is not listed. */
  roleName: string | null;
  now: Date;
};

type AssessmentHeadingProps = {
  assessment: AssessmentSummary;
  roleName: string | null;
};

type WindowCaptionProps = {
  assessment: AssessmentSummary;
  timeWindow: AssessmentTimeWindow | null;
  /** Null when no workbench time was captured. */
  activeMs: number | null;
  pullRequestCount: number;
  now: Date;
};

type DescribeWindowPositionInput = Pick<
  WindowCaptionProps,
  "assessment" | "timeWindow" | "now"
>;

/** One fact in the caption under the bar, flagged when it is a missed deadline. */
type CaptionPart = {
  text: string;
  isOverrun: boolean;
};

type ClosedLineProps = {
  assessment: AssessmentSummary;
};

type DeliveryLineProps = {
  metrics: AssessmentMetrics;
};

type ReviewBlockProps = {
  orgSlug: string;
  assessment: AssessmentSummary;
  board: AssessmentHumanReviewBoard;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Leads with the one question the window answers for this status: how long is
// left, how late it is, or when in the window the work came in.
function describeWindowPosition({
  assessment,
  timeWindow,
  now,
}: DescribeWindowPositionInput): CaptionPart | null {
  if (timeWindow === null) {
    const { invitationExpiresAt, startBy } = assessment;
    if (assessment.status === AssessmentStatus.Ready) {
      return startBy !== null && startBy > now
        ? {
            text: `Start window closes in ${formatTimeDistance({ from: now, to: startBy })}`,
            isOverrun: false,
          }
        : null;
    }
    return assessment.status === AssessmentStatus.Invited &&
      invitationExpiresAt !== null &&
      invitationExpiresAt > now
      ? {
          text: `Expires in ${formatTimeDistance({ from: now, to: invitationExpiresAt })}`,
          isOverrun: false,
        }
      : null;
  }

  const { kind, endAt, markerAt, isOverrun, dayNumber, dayCount } = timeWindow;
  const lateBy = formatTimeDistance({ from: endAt, to: markerAt });
  switch (kind) {
    case AssessmentTimeWindowKind.Invitation:
      return isOverrun
        ? { text: `Invitation lapsed ${lateBy} ago`, isOverrun }
        : {
            text: `Expires in ${formatTimeDistance({ from: now, to: endAt })}`,
            isOverrun,
          };
    case AssessmentTimeWindowKind.Working:
      return isOverrun
        ? { text: `Overdue by ${lateBy}`, isOverrun }
        : { text: `Day ${dayNumber} of ${dayCount}`, isOverrun };
    case AssessmentTimeWindowKind.Delivered:
      return isOverrun
        ? { text: `Submitted ${lateBy} late`, isOverrun }
        : { text: `Submitted on day ${dayNumber} of ${dayCount}`, isOverrun };
  }
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function AssessmentHeading({ assessment, roleName }: AssessmentHeadingProps) {
  const context = [
    roleName,
    `issued ${formatCalendarDate(assessment.milestones.invitedAt)}`,
  ].filter((part): part is string => part !== null);

  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <h2 className="truncate text-sm font-semibold">
          {assessment.briefTitle}
        </h2>
        <p className="text-muted-foreground truncate text-xs">
          {context.join(" · ")}
        </p>
      </div>
      <AssessmentStatusLabel
        status={assessment.status}
        isOverdue={assessment.isOverdue}
        audience={DashboardAudience.Business}
      />
    </div>
  );
}

function WindowCaption({
  assessment,
  timeWindow,
  activeMs,
  pullRequestCount,
  now,
}: WindowCaptionProps) {
  const isRunning =
    assessment.status === AssessmentStatus.Accepted ||
    assessment.status === AssessmentStatus.InProgress;
  const parts = [
    describeWindowPosition({ assessment, timeWindow, now }),
    activeMs === null
      ? null
      : {
          text: `${formatDurationMs(activeMs)} active of ${assessment.expectedHours}h expected`,
          isOverrun: false,
        },
    isRunning && pullRequestCount === 0
      ? { text: "no PRs yet", isOverrun: false }
      : null,
    {
      text: ASSESSMENT_ENVIRONMENT_SHORT_LABELS[assessment.environment],
      isOverrun: false,
    },
  ].filter((part): part is CaptionPart => part !== null);

  return (
    <p className="text-muted-foreground text-xs">
      {parts.map((part, index) => (
        <span key={part.text}>
          {index === 0 ? null : " · "}
          <span
            className={cn(part.isOverrun && "text-destructive font-medium")}
          >
            {part.text}
          </span>
        </span>
      ))}
    </p>
  );
}

function ClosedLine({ assessment }: ClosedLineProps) {
  const { closedAt } = assessment.milestones;
  return (
    <p className="text-muted-foreground text-sm">
      {
        ASSESSMENT_STATUS_LABELS_BY_AUDIENCE[DashboardAudience.Business][
          assessment.status
        ]
      }
      {closedAt === null ? null : ` on ${formatCalendarDate(closedAt)}`}
    </p>
  );
}

function DeliveryLine({ metrics }: DeliveryLineProps) {
  const parts = [
    `${pluralize(metrics.pullRequestCount, "PR")} (${metrics.mergedPullRequestCount} merged)`,
    pluralize(metrics.commitCount, "commit"),
    `+${metrics.totalAdditions} −${metrics.totalDeletions}`,
    metrics.ciPassRate === null
      ? null
      : `CI ${Math.round(metrics.ciPassRate * 100)}%`,
  ].filter((part): part is string => part !== null);

  return <p className="text-xs tabular-nums">{parts.join(" · ")}</p>;
}

// Scoring and completing happen on the assessment page, so only a submission
// still awaiting review gets a way there beyond the footer's link.
function ReviewBlock({ orgSlug, assessment, board }: ReviewBlockProps) {
  const completeCount = board.reviewers.filter(
    (reviewer) => reviewer.isComplete,
  ).length;

  return (
    <section aria-label="Review" className="flex flex-col gap-3 border-t pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div className="flex items-baseline gap-2">
          <span className="text-sm font-medium">Review</span>
          <span className="font-mono text-sm">
            {board.overallWeightedMean === null
              ? "—"
              : `${board.overallWeightedMean.toFixed(2)} / ${ASSESSMENT_HUMAN_REVIEW_MAX_SCORE}`}
          </span>
        </div>
        <span className="text-muted-foreground text-xs">
          {board.reviewers.length === 0
            ? "Nobody has scored yet"
            : `${completeCount} of ${pluralize(board.reviewers.length, "reviewer")} complete`}
        </span>
      </div>
      {board.reviewers.length === 0 ? null : (
        <ScoreBarList
          aria-label="Mean score by rubric criterion"
          max={ASSESSMENT_HUMAN_REVIEW_MAX_SCORE}
          rows={computeCriterionMeans(board).map((criterion) => ({
            id: criterion.criterionId,
            label: criterion.title,
            score: criterion.mean,
          }))}
        />
      )}
      {assessment.status === AssessmentStatus.Submitted ? (
        <Link
          href={buildOrgAssessmentRoute({
            slug: orgSlug,
            assessmentId: assessment.id,
          })}
          className="text-primary inline-flex w-fit cursor-pointer items-center gap-1 text-sm font-medium hover:underline"
        >
          Score this submission
          <ArrowRight aria-hidden className="size-3.5" />
        </Link>
      ) : null}
    </section>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The focused assessment: how much of its window is used, what was delivered, and its review. */
export async function CandidateCurrentAssessment({
  orgSlug,
  reads,
  pullRequestsPromise,
  roleName,
  now,
}: CandidateCurrentAssessmentProps) {
  const { assessment } = reads;
  const [dashboard, board, pullRequests] = await Promise.all([
    reads.dashboard,
    reads.review,
    pullRequestsPromise,
  ]);
  const isClosed =
    ASSESSMENT_TERMINAL_STATUSES.includes(assessment.status) &&
    assessment.status !== AssessmentStatus.Completed;
  const activeMs =
    dashboard.disclosureVersion !== AssessmentDisclosureVersion.V1 &&
    dashboard.workbench.kind === WorkbenchDisclosureKind.Available
      ? dashboard.workbench.metrics.activeMs
      : null;
  // Drafts are left out, as they are from the PR count beside the bar.
  const timeWindow = buildAssessmentTimeWindow({
    assessment,
    pullRequestOpenedAts: pullRequests
      .filter((pullRequest) => !pullRequest.isDraft)
      .map((pullRequest) => pullRequest.openedAt),
    now,
  });
  const { metrics } = dashboard;

  return (
    <ListBox>
      <div className="flex flex-col gap-4 px-4 py-4">
        <AssessmentHeading assessment={assessment} roleName={roleName} />
        {isClosed ? (
          <ClosedLine assessment={assessment} />
        ) : (
          <div className="flex flex-col gap-2">
            {timeWindow === null ? null : (
              <AssessmentTimeWindowBar
                timeWindow={timeWindow}
                displayTimeZone={assessment.displayTimeZone}
              />
            )}
            <WindowCaption
              assessment={assessment}
              timeWindow={timeWindow}
              activeMs={activeMs}
              pullRequestCount={metrics.pullRequestCount}
              now={now}
            />
          </div>
        )}
        {metrics.pullRequestCount > 0 || metrics.commitCount > 0 ? (
          <DeliveryLine metrics={metrics} />
        ) : null}
        {board === null ? null : (
          <ReviewBlock
            orgSlug={orgSlug}
            assessment={assessment}
            board={board}
          />
        )}
      </div>

      <ListBoxFooter>
        <Link
          href={buildOrgAssessmentRoute({
            slug: orgSlug,
            assessmentId: assessment.id,
          })}
          className="text-primary ml-auto inline-flex cursor-pointer items-center gap-1 font-medium hover:underline"
        >
          Open full analytics
          <ArrowRight aria-hidden className="size-3.5" />
        </Link>
      </ListBoxFooter>
    </ListBox>
  );
}
