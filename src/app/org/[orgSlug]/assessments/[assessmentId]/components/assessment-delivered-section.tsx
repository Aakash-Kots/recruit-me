import type { Icon } from "@phosphor-icons/react";
import {
  ChatCircle,
  CheckCircle,
  GitCommit,
  GitMerge,
  GitPullRequest,
} from "@phosphor-icons/react/ssr";
import { AssessmentAnswerCard } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-answer-card";
import { AssessmentDetailBlock } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-block";
import { PullRequestChecks } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/pull-request-checks";
import { PullRequestTable } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/pull-request-table";
import { PULL_REQUEST_STATE_LABELS } from "@/lib/constants/assessments";
import {
  AssessmentAnswerCardVariant,
  AssessmentDetailSection,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type {
  AssessmentBusinessDetail,
  AssessmentMetrics,
  AssessmentPullRequestView,
  AssessmentTimeWindow,
  DeliveryReading,
} from "@/lib/types/assessments";
import { AssessmentSizeDistribution } from "@/shared-components/assessment-size-distribution";
import { AssessmentTimeWindowBar } from "@/shared-components/assessment-time-window-bar";
import {
  ListBox,
  ListBoxFooter,
  ListBoxRow,
  ListBoxRows,
} from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentDeliveredCardProps = {
  delivery: DeliveryReading;
  timeWindow: AssessmentTimeWindow | null;
  displayTimeZone: string;
};

type AssessmentDeliveredDetailProps = {
  detail: AssessmentBusinessDetail;
  submittedPullRequest: AssessmentPullRequestView | null;
  pullRequests: AssessmentPullRequestView[];
  metrics: AssessmentMetrics;
};

type MilestoneListProps = {
  detail: AssessmentBusinessDetail;
};

/** One dated line of the milestone list. */
type MilestoneRow = {
  label: string;
  at: Date;
};

type SubmittedPullRequestRowProps = {
  pullRequest: AssessmentPullRequestView;
};

type DeliveryFactsProps = {
  metrics: AssessmentMetrics;
};

type DeliveryFactProps = {
  icon: Icon;
  label: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Deadlines sit among the milestones in date order, so an early or late
// submission reads straight off the list. closedAt covers decline, expiry and cancel.
function listMilestoneRows(detail: AssessmentBusinessDetail): MilestoneRow[] {
  const { milestones } = detail;
  return [
    { label: "Invited", at: milestones.invitedAt },
    {
      label: "Invite expires",
      at:
        detail.status === AssessmentStatus.Invited
          ? (detail.invitation?.expiresAt ?? null)
          : null,
    },
    { label: "Accepted", at: milestones.acceptedAt },
    { label: "Started", at: milestones.startedAt },
    { label: "Submitted", at: milestones.submittedAt },
    { label: "Due", at: detail.dueAt },
    { label: "Completed", at: milestones.completedAt },
    { label: "Closed", at: milestones.closedAt },
  ]
    .flatMap((row) =>
      row.at === null ? [] : [{ label: row.label, at: row.at }],
    )
    .toSorted((left, right) => left.at.getTime() - right.at.getTime());
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function MilestoneList({ detail }: MilestoneListProps) {
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1.5 text-sm">
      {listMilestoneRows(detail).map((row) => (
        <div key={row.label} className="contents">
          <dt className="text-muted-foreground">{row.label}</dt>
          <dd className="font-mono text-xs tabular-nums">
            {formatDateTime({
              value: row.at,
              timeZone: detail.displayTimeZone,
            })}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function SubmittedPullRequestRow({
  pullRequest,
}: SubmittedPullRequestRowProps) {
  return (
    <ListBoxRow>
      <GitPullRequest
        aria-hidden
        className="text-muted-foreground size-4 shrink-0"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <a
          href={pullRequest.htmlUrl}
          target="_blank"
          rel="noreferrer"
          className="hover:text-primary flex min-w-0 cursor-pointer items-baseline gap-2 text-sm font-medium transition-colors"
        >
          <span className="text-muted-foreground font-mono">
            #{pullRequest.number}
          </span>
          <span className="truncate">{pullRequest.title}</span>
        </a>
        <span className="text-muted-foreground font-mono text-xs tabular-nums">
          +{pullRequest.additions} −{pullRequest.deletions} ·{" "}
          {pluralize(pullRequest.changedFileCount, "file")} ·{" "}
          {pluralize(pullRequest.commitCount, "commit")} ·{" "}
          {PULL_REQUEST_STATE_LABELS[pullRequest.state]}
        </span>
      </div>
      <PullRequestChecks
        verdict={pullRequest.ciVerdict}
        checkRuns={pullRequest.checkRuns}
      />
    </ListBoxRow>
  );
}

function DeliveryFact({ icon: FactIcon, label }: DeliveryFactProps) {
  return (
    <span className="inline-flex items-center gap-1.5 tabular-nums">
      <FactIcon aria-hidden className="size-3.5 shrink-0" />
      {label}
    </span>
  );
}

function DeliveryFacts({ metrics }: DeliveryFactsProps) {
  return (
    <ListBoxFooter>
      <DeliveryFact
        icon={GitPullRequest}
        label={pluralize(metrics.pullRequestCount, "pull request")}
      />
      <DeliveryFact
        icon={GitMerge}
        label={`${metrics.mergedPullRequestCount} merged`}
      />
      <DeliveryFact
        icon={GitCommit}
        label={pluralize(metrics.commitCount, "commit")}
      />
      <DeliveryFact
        icon={ChatCircle}
        label={pluralize(metrics.changesRequestedCount, "change request")}
      />
      {metrics.ciPassRate === null ? null : (
        <DeliveryFact
          icon={CheckCircle}
          label={`${Math.round(metrics.ciPassRate * 100)}% of checks passed`}
        />
      )}
    </ListBoxFooter>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The card answers "did it arrive, and when" with a sentence and the time bar;
// the pull requests and the dates behind them wait in the sheet.
/** The overview card for delivery: the headline, its pill, and the time window bar. */
export function AssessmentDeliveredCard({
  delivery,
  timeWindow,
  displayTimeZone,
}: AssessmentDeliveredCardProps) {
  return (
    <AssessmentAnswerCard
      variant={AssessmentAnswerCardVariant.Content}
      section={AssessmentDetailSection.Delivered}
      answer={delivery.headline}
      pill={delivery.pill}
    >
      {timeWindow === null ? null : (
        <AssessmentTimeWindowBar
          timeWindow={timeWindow}
          displayTimeZone={displayTimeZone}
        />
      )}
    </AssessmentAnswerCard>
  );
}

/** The delivered sheet: the submission, the repository totals, every dated milestone, and all pull requests. */
export function AssessmentDeliveredDetail({
  detail,
  submittedPullRequest,
  pullRequests,
  metrics,
}: AssessmentDeliveredDetailProps) {
  const hasFacts = metrics.pullRequestCount > 0 || metrics.commitCount > 0;

  return (
    <>
      {detail.repository === null ? null : (
        <AssessmentDetailBlock title="Submission">
          <ListBox>
            <ListBoxRows>
              {submittedPullRequest === null ? (
                <ListBoxRow>
                  <GitPullRequest
                    aria-hidden
                    className="text-muted-foreground size-4 shrink-0"
                  />
                  <span className="text-muted-foreground text-sm">
                    No pull request submitted
                  </span>
                </ListBoxRow>
              ) : (
                <SubmittedPullRequestRow pullRequest={submittedPullRequest} />
              )}
            </ListBoxRows>
            {hasFacts ? <DeliveryFacts metrics={metrics} /> : null}
          </ListBox>
        </AssessmentDetailBlock>
      )}
      <AssessmentDetailBlock title="Milestones">
        <MilestoneList detail={detail} />
      </AssessmentDetailBlock>
      {pullRequests.length === 0 ? null : (
        <AssessmentDetailBlock
          title={`All pull requests (${pullRequests.length})`}
        >
          <PullRequestTable pullRequests={pullRequests} />
          <AssessmentSizeDistribution metrics={metrics} />
        </AssessmentDetailBlock>
      )}
    </>
  );
}
