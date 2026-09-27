import { Gear, MagnifyingGlass, Plus } from "@phosphor-icons/react/ssr";
import { notFound } from "next/navigation";
import Link from "next/link";
import { AddRoleAssessmentDialog } from "@/app/org/[orgSlug]/roles/[roleId]/components/add-role-assessment-dialog";
import { RoleLeads } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-leads";
import {
  ROLE_STATUS_LABELS,
  ROLE_STATUS_TONES,
} from "@/lib/constants/roles";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { OrgSection } from "@/lib/enums/organizations";
import { RoleStatus, RoleView } from "@/lib/enums/roles";
import { RoleNotFoundError } from "@/lib/errors/roles";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { readRoleLeadsUrlState } from "@/lib/helpers/roles/read-role-leads-url-state";
import {
  buildOrgRoleRoute,
  buildOrgRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { RoleLeadsRawSearchParams } from "@/lib/types/roles";
import { Button } from "@/shadcn-components/button";
import { BreadcrumbTrailSetter } from "@/shared-components/breadcrumb-trail-setter";
import { PageHeader } from "@/shared-components/page-header";
import { StatePill } from "@/shared-components/state-pill";
import { requireWorkspace } from "@/server/organizations";
import { listAvailableRoleBriefs } from "@/server/services/roles/list-available-role-briefs";
import { loadRoleGrid } from "@/server/services/roles/load-role-grid";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RolePanelProps = {
  orgSlug: string;
  roleId: string;
  rawSearchParams: RoleLeadsRawSearchParams;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Gates access, reads the role's grid, and frames it with the role header. */
export async function RolePanel({
  orgSlug,
  roleId,
  rawSearchParams,
}: RolePanelProps) {
  const workspace = await requireWorkspace(orgSlug);
  const isManager = ORGANIZATION_MANAGER_ROLES.includes(workspace.role);

  // A role of another workspace and one that never existed are the same
  // answer here, which is what keeps an id from leaking a workspace's contents.
  const [{ role, roleAssessments, candidates }, availableBriefs] = await Promise.all([
    loadRoleGrid({
      organizationId: workspace.organizationId,
      actorUserId: workspace.userId,
      roleId,
    }),
    isManager
      ? listAvailableRoleBriefs({
          organizationId: workspace.organizationId,
          actorUserId: workspace.userId,
          roleId,
        })
      : null,
  ]).catch((error: unknown) => {
    if (error instanceof RoleNotFoundError) notFound();
    throw error;
  });

  const rolesHref = buildOrgRoute({ slug: orgSlug, section: OrgSection.Roles });
  const searchHref = buildOrgRoute({ slug: orgSlug, section: OrgSection.Search });
  const isOpen = role.status === RoleStatus.Open;
  const settingsHref = buildOrgRoleRoute({
    slug: orgSlug,
    roleId,
    view: RoleView.Settings,
  });
  const meta = [
    role.description,
    `created ${formatCalendarDate(role.createdAt)}`,
    pluralize(role.activeLeadCount, "active lead"),
  ].filter((part): part is string => part !== null && part.length > 0);

  return (
    <div className="flex w-full flex-col gap-6">
      <BreadcrumbTrailSetter
        items={[
          { label: "Roles", href: rolesHref },
          { label: role.name, href: null },
        ]}
      />

      <PageHeader
        title={role.name}
        state={
          <StatePill
            tone={ROLE_STATUS_TONES[role.status]}
            label={ROLE_STATUS_LABELS[role.status]}
          />
        }
        meta={meta.join(" · ")}
        actions={
          <>
            {availableBriefs === null ? null : (
              <AddRoleAssessmentDialog
                organizationId={workspace.organizationId}
                orgSlug={orgSlug}
                roleId={roleId}
                availableBriefs={availableBriefs}
                trigger={
                  <Button variant="outline" size="sm" className="cursor-pointer">
                    <Plus aria-hidden />
                    Add assessment
                  </Button>
                }
              />
            )}
            <Button asChild variant="outline" size="sm" className="cursor-pointer">
              <Link href={settingsHref}>
                <Gear aria-hidden />
                Role settings
              </Link>
            </Button>
            {/* A closed role takes no new leads, so there is nobody to go and find. */}
            {isOpen ? (
              <Button asChild size="sm" className="cursor-pointer">
                <Link href={searchHref}>
                  <MagnifyingGlass aria-hidden />
                  Find candidates
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      <RoleLeads
        organizationId={workspace.organizationId}
        orgSlug={orgSlug}
        roleId={roleId}
        roleName={role.name}
        roleStatus={role.status}
        roleAssessments={roleAssessments}
        candidates={candidates}
        initialUrlState={readRoleLeadsUrlState(rawSearchParams)}
        searchHref={searchHref}
        availableBriefs={availableBriefs}
      />
    </div>
  );
}
