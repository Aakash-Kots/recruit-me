import { ArrowRight, Briefcase, Kanban } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { OverviewCard } from "@/app/org/[orgSlug]/(overview)/components/overview-card";
import { OverviewRow } from "@/app/org/[orgSlug]/(overview)/components/overview-row";
import { CreateRoleForm } from "@/app/org/[orgSlug]/roles/components/create-role-form";
import { OVERVIEW_OPEN_ROLES_LIMIT } from "@/lib/constants/organizations";
import { AvatarSize } from "@/lib/enums/avatar";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { OrgSection, OverviewRowKind } from "@/lib/enums/organizations";
import {
  buildOrgRoleRoute,
  buildOrgRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { OverviewRoleProgress } from "@/lib/types/organizations";
import type { RoleSummary } from "@/lib/types/roles";
import { EmptyState } from "@/shared-components/empty-state";
import { RoleAvatar } from "@/shared-components/role-avatar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OpenRolesSectionProps = {
  organizationId: string;
  orgSlug: string;
  /** The workspace's open roles, newest first. */
  openRoles: RoleSummary[];
  progressByRoleId: ReadonlyMap<string, OverviewRoleProgress>;
};

type OpenRoleRowProps = {
  orgSlug: string;
  role: RoleSummary;
  progress: OverviewRoleProgress;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EMPTY_ROLE_PROGRESS: OverviewRoleProgress = {
  toReviewCount: 0,
  inProgressCount: 0,
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function OpenRoleRow({ orgSlug, role, progress }: OpenRoleRowProps) {
  const href = buildOrgRoleRoute({ slug: orgSlug, roleId: role.id });

  return (
    <OverviewRow
      kind={OverviewRowKind.WholeRowLink}
      leading={<RoleAvatar category={role.category} size={AvatarSize.Md} />}
      title={role.name}
      href={href}
      aside={null}
      detail={`${progress.toReviewCount} to review · ${progress.inProgressCount} in progress`}
    />
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The workspace's most recent open roles and where each one's candidates stand, with a way through to all of them. */
export function OpenRolesSection({
  organizationId,
  orgSlug,
  openRoles,
  progressByRoleId,
}: OpenRolesSectionProps) {
  return (
    <OverviewCard
      title="Open roles"
      icon={Briefcase}
      count={openRoles.length}
      action={
        <Link
          href={buildOrgRoute({ slug: orgSlug, section: OrgSection.Roles })}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 inline-flex cursor-pointer items-center gap-1 rounded-sm text-sm outline-none focus-visible:ring-[3px]"
        >
          View all
          <ArrowRight aria-hidden className="size-3.5" />
        </Link>
      }
    >
      {openRoles.length === 0 ? (
        <EmptyState
          icon={Kanban}
          title="No open roles"
          description="A role is one position you are hiring for. Start one to shortlist candidates and assess them for it."
          action={
            <CreateRoleForm organizationId={organizationId} orgSlug={orgSlug} />
          }
          placement={EmptyStatePlacement.InBox}
        />
      ) : (
        <ul className="divide-border flex flex-col divide-y">
          {openRoles.slice(0, OVERVIEW_OPEN_ROLES_LIMIT).map((role) => (
            <OpenRoleRow
              key={role.id}
              orgSlug={orgSlug}
              role={role}
              progress={progressByRoleId.get(role.id) ?? EMPTY_ROLE_PROGRESS}
            />
          ))}
        </ul>
      )}
    </OverviewCard>
  );
}
