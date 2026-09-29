import { Hourglass, MagnifyingGlass } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { OverviewCard } from "@/app/org/[orgSlug]/(overview)/components/overview-card";
import { OverviewRow } from "@/app/org/[orgSlug]/(overview)/components/overview-row";
import { OVERVIEW_WAITING_LIMIT } from "@/lib/constants/organizations";
import { ASSESSMENT_STATUS_LABELS_BY_AUDIENCE } from "@/lib/constants/assessments";
import { AssessmentStatus, DashboardAudience } from "@/lib/enums/assessments";
import { AvatarSize } from "@/lib/enums/avatar";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { OrgSection, OverviewRowKind } from "@/lib/enums/organizations";
import { formatTimeDistance } from "@/lib/helpers/common/format-time-distance";
import { appendRoleName } from "@/lib/helpers/organizations/append-role-name";
import {
  buildOrgAssessmentRoute,
  buildOrgRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { OverviewWaitingItem } from "@/lib/types/organizations";
import { Button } from "@/shadcn-components/button";
import { EmptyState } from "@/shared-components/empty-state";
import { UserAvatar } from "@/shared-components/user-avatar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WaitingOnCandidatesSectionProps = {
  orgSlug: string;
  /** Already ordered soonest deadline first. */
  items: OverviewWaitingItem[];
  roleNameByRoleAssessmentId: ReadonlyMap<string, string>;
  now: Date;
};

type WaitingRowProps = {
  orgSlug: string;
  item: OverviewWaitingItem;
  roleName: string | undefined;
  now: Date;
};

type WaitingDeadlineInput = {
  item: OverviewWaitingItem;
  now: Date;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const WAITING_DEADLINE_PREFIX_BY_STATUS: Partial<Record<AssessmentStatus, string>> = {
  [AssessmentStatus.Invited]: "expires in",
  [AssessmentStatus.Ready]: "start within",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toWaitingDeadline({ item, now }: WaitingDeadlineInput): string | null {
  if (item.deadline === null) return null;
  const prefix = WAITING_DEADLINE_PREFIX_BY_STATUS[item.assessment.status] ?? "due in";
  return `${prefix} ${formatTimeDistance({ from: now, to: item.deadline })}`;
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function WaitingRow({ orgSlug, item, roleName, now }: WaitingRowProps) {
  const href = buildOrgAssessmentRoute({ slug: orgSlug, assessmentId: item.assessment.id });
  const statusLabel =
    ASSESSMENT_STATUS_LABELS_BY_AUDIENCE[DashboardAudience.Business][item.assessment.status];

  return (
    <OverviewRow
      kind={OverviewRowKind.WholeRowLink}
      leading={<UserAvatar name={item.assessment.candidateName} image={null} size={AvatarSize.Md} />}
      title={item.assessment.candidateName}
      href={href}
      aside={toWaitingDeadline({ item, now })}
      detail={appendRoleName(`${statusLabel} · ${item.assessment.briefTitle}`, roleName)}
    />
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Assessments with the candidate and still on time, so the team can see what is coming without acting on it. */
export function WaitingOnCandidatesSection({
  orgSlug,
  items,
  roleNameByRoleAssessmentId,
  now,
}: WaitingOnCandidatesSectionProps) {
  const visible = items.slice(0, OVERVIEW_WAITING_LIMIT);

  return (
    <OverviewCard
      title="Waiting on candidates"
      icon={Hourglass}
      count={items.length}
      footer={
        items.length > visible.length
          ? `Showing the ${visible.length} soonest due of ${items.length}`
          : undefined
      }
    >
      {visible.length === 0 ? (
        <EmptyState
          icon={Hourglass}
          title="Nobody is mid-assessment"
          description="Candidates you send an assessment to show up here until they submit."
          action={
            <Button asChild variant="outline" size="sm" className="cursor-pointer">
              <Link href={buildOrgRoute({ slug: orgSlug, section: OrgSection.Search })}>
                <MagnifyingGlass aria-hidden />
                Find candidates
              </Link>
            </Button>
          }
          placement={EmptyStatePlacement.InBox}
        />
      ) : (
        <ul className="divide-border flex flex-col divide-y">
          {visible.map((item) => (
            <WaitingRow
              key={item.assessment.id}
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
