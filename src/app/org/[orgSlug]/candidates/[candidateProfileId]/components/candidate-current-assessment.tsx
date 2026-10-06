import { ArrowRight } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { ASSESSMENT_KIND_POLICIES } from "@/lib/constants/assessment-kinds";
import {
  ASSESSMENT_ENVIRONMENT_SHORT_LABELS,
  ASSESSMENT_STATUS_LABELS_BY_AUDIENCE,
  ASSESSMENT_TERMINAL_STATUSES,
} from "@/lib/constants/assessments";
import {
  AssessmentDetailSection,
  AssessmentDisclosureVersion,
  AssessmentKind,
  AssessmentStatus,
  AssessmentTimeWindowKind,
  DashboardAudience,
} from "@/lib/enums/assessments";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { CaptureMetricName } from "@/lib/enums/capture";
import { WorkingWithAiKind } from "@/lib/enums/capture-query";
import { buildAssessmentTimeWindow } from "@/lib/helpers/assessments/build-assessment-time-window";
import { cn } from "@/lib/helpers/common/cn";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { formatTimeDistance } from "@/lib/helpers/common/format-time-distance";
import { pluralize } from "@/lib/helpers/common/pluralize";
import {
  buildOrgAssessmentRoute,
  buildOrgAssessmentSectionRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { AssessmentFollowUpSummary } from "@/lib/types/assessment-follow-ups";
import type {
  AssessmentMetrics,
  AssessmentPullRequestView,
  AssessmentSummary,
  AssessmentTimeWindow,
} from "@/lib/types/assessments";
import type { CandidateAssessmentReads } from "@/lib/types/candidates";
import { AssessmentStatusLabel } from "@/shared-components/assessment-status-label";
import { AssessmentTimeWindowBar } from "@/shared-components/assessment-time-window-bar";
import { ListBox, ListBoxFooter } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateCurrentAssessmentProps = {
  orgSlug: string;
  reads: CandidateAssessmentReads;
  pullRequestsPromise: Promise<AssessmentPullRequestView[]>;
  /** The role the assessment's role candidate sits in, or null when that role candidate is not listed. */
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
  /** Null when no active time was captured. */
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

type FollowUpLineProps = {
  orgSlug: string;
  assessmentId: string;
  followUp: AssessmentFollowUpSummary;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The follow-up's state in one phrase, dated where a date answers "when". */
function describeFollowUpState(followUp: AssessmentFollowUpSummary): string {
  switch (followUp.status) {
    case AssessmentFollowUpStatus.Pending:
      return `awaiting start, due ${formatCalendarDate(followUp.dueAt)}`;
    case AssessmentFollowUpStatus.InProgress:
      return "in progress";
    case AssessmentFollowUpStatus.Completed:
      return followUp.startedAt === null || followUp.completedAt === null
        ? "completed"
        : `completed in ${formatDurationMs(followUp.completedAt.getTime() - followUp.startedAt.getTime())}`;
    case AssessmentFollowUpStatus.Expired:
      return followUp.startedAt === null
        ? "expired unstarted"
        : "ran out of time";
  }
}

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
      text:
        assessment.kind === AssessmentKind.Code
          ? ASSESSMENT_ENVIRONMENT_SHORT_LABELS[assessment.environment]
          : ASSESSMENT_KIND_POLICIES[assessment.kind].label,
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

function FollowUpLine({ orgSlug, assessmentId, followUp }: FollowUpLineProps) {
  return (
    <p className="text-xs">
      <Link
        href={buildOrgAssessmentSectionRoute({
          slug: orgSlug,
          assessmentId,
          section: AssessmentDetailSection.FollowUp,
        })}
        className="cursor-pointer font-medium hover:underline"
      >
        Follow-up
      </Link>
      <span className="text-muted-foreground">
        {" "}
        · {describeFollowUpState(followUp)} ·{" "}
        {pluralize(followUp.questionCount, "question")}
      </span>
    </p>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The focused assessment: how much of its window is used and what was delivered. */
export async function CandidateCurrentAssessment({
  orgSlug,
  reads,
  pullRequestsPromise,
  roleName,
  now,
}: CandidateCurrentAssessmentProps) {
  const { assessment } = reads;
  const [dashboard, pullRequests, followUp] = await Promise.all([
    reads.dashboard,
    pullRequestsPromise,
    reads.followUp,
  ]);
  const isClosed =
    ASSESSMENT_TERMINAL_STATUSES.includes(assessment.status) &&
    assessment.status !== AssessmentStatus.Completed;
  const activeMs =
    dashboard.disclosureVersion !== AssessmentDisclosureVersion.V1 &&
    dashboard.workingWithAi.kind === WorkingWithAiKind.Available
      ? (dashboard.workingWithAi.metrics[CaptureMetricName.ActiveMs] ?? null)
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
        {followUp === null ? null : (
          <FollowUpLine
            orgSlug={orgSlug}
            assessmentId={assessment.id}
            followUp={followUp}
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
