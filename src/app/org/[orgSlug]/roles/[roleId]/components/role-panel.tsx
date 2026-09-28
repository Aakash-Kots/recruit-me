import { Gear, MagnifyingGlass, Plus } from "@phosphor-icons/react/ssr";
import { notFound } from "next/navigation";
import { AddRoleAssessmentDialog } from "@/app/org/[orgSlug]/roles/[roleId]/components/add-role-assessment-dialog";
import { RoleCandidatesPanel } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-candidates-panel";
import {
  ROLE_STATUS_LABELS,
  ROLE_STATUS_TONES,
} from "@/lib/constants/roles";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import { OrgSection } from "@/lib/enums/organizations";
import { RoleStatus, RoleView } from "@/lib/enums/roles";
import { RoleNotFoundError } from "@/lib/errors/roles";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { readRoleCandidatesUrlState } from "@/lib/helpers/roles/read-role-candidates-url-state";
import {
  buildOrgRoleRoute,
  buildOrgRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { RoleCandidatesRawSearchParams } from "@/lib/types/roles";
import { BreadcrumbTrailSetter } from "@/shared-components/breadcrumb-trail-setter";
import { GlassIconButton } from "@/shared-components/glass-icon-button";
import { PageHeader } from "@/shared-components/page-header";
import { requireWorkspace } from "@/server/organizations";
import { loadRoleGrid } from "@/server/services/roles/load-role-grid";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RolePanelProps = {
  orgSlug: string;
  roleId: string;
  rawSearchParams: RoleCandidatesRawSearchParams;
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
  const { role, roleAssessments, candidates } = await loadRoleGrid({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
    roleId,
  }).catch((error: unknown) => {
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
    `created ${formatCalendarDate(role.createdAt)}`,
    pluralize(role.activeCandidateCount, "active candidate"),
  ];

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
        status={{
          tone: ROLE_STATUS_TONES[role.status],
          label: ROLE_STATUS_LABELS[role.status],
        }}
        meta={meta.join(" · ")}
        description={role.description}
        actions={
          <>
            {isManager ? (
              <AddRoleAssessmentDialog
                organizationId={workspace.organizationId}
                orgSlug={orgSlug}
                roleId={roleId}
                trigger={
                  <GlassIconButton
                    variant={GlassIconButtonVariant.Secondary}
                    label="Add assessment"
                  >
                    <Plus aria-hidden />
                  </GlassIconButton>
                }
              />
            ) : null}
            <GlassIconButton
              variant={GlassIconButtonVariant.Secondary}
              label="Role settings"
              href={settingsHref}
            >
              <Gear aria-hidden />
            </GlassIconButton>
            {/* A closed role takes no new role candidates, so there is nobody to go and find. */}
            {isOpen ? (
              <GlassIconButton
                variant={GlassIconButtonVariant.Primary}
                label="Find candidates"
                href={searchHref}
              >
                <MagnifyingGlass aria-hidden />
              </GlassIconButton>
            ) : null}
          </>
        }
      />

      <RoleCandidatesPanel
        organizationId={workspace.organizationId}
        orgSlug={orgSlug}
        roleId={roleId}
        roleName={role.name}
        roleStatus={role.status}
        roleAssessments={roleAssessments}
        candidates={candidates}
        initialUrlState={readRoleCandidatesUrlState(rawSearchParams)}
        searchHref={searchHref}
        canManage={isManager}
      />
    </div>
  );
}
