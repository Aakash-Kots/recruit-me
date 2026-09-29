import { ArrowRight, CheckCircle, Lightning } from "@phosphor-icons/react/ssr";
import { differenceInDays } from "date-fns";
import Link from "next/link";
import { OverviewCard } from "@/app/org/[orgSlug]/(overview)/components/overview-card";
import { OverviewRow } from "@/app/org/[orgSlug]/(overview)/components/overview-row";
import {
  OVERVIEW_ATTENTION_LIMIT,
  OVERVIEW_STALE_WAIT_DAYS,
} from "@/lib/constants/organizations";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { AvatarSize } from "@/lib/enums/avatar";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { OverviewAttentionKind, OverviewRowKind } from "@/lib/enums/organizations";
import { formatTimeDistance } from "@/lib/helpers/common/format-time-distance";
import { appendRoleName } from "@/lib/helpers/organizations/append-role-name";
import { buildOrgAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import type { OverviewAttentionItem } from "@/lib/types/organizations";
import { EmptyState } from "@/shared-components/empty-state";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { UserAvatar } from "@/shared-components/user-avatar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type YourMoveSectionProps = {
  orgSlug: string;
  /** Already ordered longest waiting first. */
  items: OverviewAttentionItem[];
  roleNameByRoleAssessmentId: ReadonlyMap<string, string>;
  now: Date;
};

type YourMoveRowProps = {
  orgSlug: string;
  item: OverviewAttentionItem;
  roleName: string | undefined;
  now: Date;
};

type YourMoveRowCopy = {
  detail: string;
  wait: string;
  actionLabel: string;
};

type YourMoveRowCopyInput = {
  item: OverviewAttentionItem;
  roleName: string | undefined;
  now: Date;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toYourMoveRowCopy({ item, roleName, now }: YourMoveRowCopyInput): YourMoveRowCopy {
  const { assessment } = item;
  const waited = formatTimeDistance({ from: item.since, to: now });

  if (item.kind === OverviewAttentionKind.AssessmentSubmitted) {
    return {
      detail: appendRoleName(`Submitted ${assessment.briefTitle}`, roleName),
      wait: `waiting ${waited}`,
      actionLabel: "Review",
    };
  }
  return {
    detail: appendRoleName(
      assessment.status === AssessmentStatus.Invited
        ? `Invitation to ${assessment.briefTitle} lapsed unanswered`
        : assessment.status === AssessmentStatus.Ready
          ? `${assessment.briefTitle} was never started`
          : `${assessment.briefTitle} is past its deadline`,
      roleName,
    ),
    wait: `overdue by ${waited}`,
    actionLabel: "Open",
  };
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Red is kept for what is already late; a submission that has sat a few days
// only steps up to full-strength text.
function YourMoveRow({ orgSlug, item, roleName, now }: YourMoveRowProps) {
  const copy = toYourMoveRowCopy({ item, roleName, now });
  const href = buildOrgAssessmentRoute({ slug: orgSlug, assessmentId: item.assessment.id });
  const isOverdue = item.kind === OverviewAttentionKind.AssessmentOverdue;
  const isStale = differenceInDays(now, item.since) >= OVERVIEW_STALE_WAIT_DAYS;

  return (
    <OverviewRow
      kind={OverviewRowKind.WithAction}
      leading={<UserAvatar name={item.assessment.candidateName} image={null} size={AvatarSize.Md} />}
      title={item.assessment.candidateName}
      href={href}
      aside={copy.wait}
      asideClassName={isOverdue ? "text-status-red" : isStale ? "text-foreground" : undefined}
      detail={copy.detail}
      action={
        <PrimaryCtaButton asChild size="sm" className="cursor-pointer">
          <Link href={href}>
            {copy.actionLabel}
            <ArrowRight aria-hidden />
          </Link>
        </PrimaryCtaButton>
      }
    />
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Work waiting on the team, each with its next step: submissions to review and lapsed deadlines to chase. */
export function YourMoveSection({
  orgSlug,
  items,
  roleNameByRoleAssessmentId,
  now,
}: YourMoveSectionProps) {
  const visible = items.slice(0, OVERVIEW_ATTENTION_LIMIT);

  return (
    <OverviewCard
      title="Your move"
      icon={Lightning}
      count={items.length}
      footer={
        items.length > visible.length
          ? `Showing the ${visible.length} longest waiting of ${items.length}`
          : undefined
      }
    >
      {visible.length === 0 ? (
        <EmptyState
          icon={CheckCircle}
          title="You're all caught up"
          description="Submissions to review and missed deadlines land here."
          placement={EmptyStatePlacement.InBox}
        />
      ) : (
        <ul className="divide-border flex flex-col divide-y">
          {visible.map((item) => (
            <YourMoveRow
              key={`${item.kind}:${item.assessment.id}`}
              orgSlug={orgSlug}
              item={item}
              roleName={roleNameByRoleAssessmentId.get(item.assessment.roleAssessmentId)}
              now={now}
            />
          ))}
        </ul>
      )}
    </OverviewCard>
  );
}
