import { Gear, MagnifyingGlass, Plus } from "@phosphor-icons/react/ssr";
import { notFound } from "next/navigation";
import { RoleCandidatesPanel } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-candidates-panel";
import {
  ROLE_STATUS_LABELS,
  ROLE_STATUS_TONES,
} from "@/lib/constants/roles";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import { TourTarget } from "@/lib/enums/onboarding";
import { OrgSection } from "@/lib/enums/organizations";
import { RoleStatus, RoleView } from "@/lib/enums/roles";
import { RoleNotFoundError } from "@/lib/errors/roles";
import { readRoleCandidatesUrlState } from "@/lib/helpers/roles/read-role-candidates-url-state";
import {
  buildOrgNewRoleAssessmentRoute,
  buildOrgRoleRoute,
  buildOrgRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { RoleCandidatesRawSearchParams } from "@/lib/types/roles";
import { ClampedDescription } from "@/shared-components/clamped-description";
import { GlassIconButton } from "@/shared-components/glass-icon-button";
import { PageHeader } from "@/shared-components/page-header";
import { TourAnchor } from "@/shared-components/tour-anchor";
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

  const searchHref = buildOrgRoute({ slug: orgSlug, section: OrgSection.Search });
  const isOpen = role.status === RoleStatus.Open;
  const settingsHref = buildOrgRoleRoute({
    slug: orgSlug,
    roleId,
    view: RoleView.Settings,
  });

  const roleHeader = (
    <div className="flex flex-col gap-2">
      <PageHeader
        title={role.name}
        // Open is the normal state of a role, so only a closed one is called out.
        status={
          isOpen
            ? undefined
            : {
                tone: ROLE_STATUS_TONES[role.status],
                label: ROLE_STATUS_LABELS[role.status],
              }
        }
        divider={false}
        actions={
          <>
            {isManager ? (
              <TourAnchor target={TourTarget.RoleAddAssessment}>
                <GlassIconButton
                  variant={GlassIconButtonVariant.Secondary}
                  label="Add assessment"
                  href={buildOrgNewRoleAssessmentRoute({ slug: orgSlug, roleId })}
                >
                  <Plus aria-hidden />
                </GlassIconButton>
              </TourAnchor>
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

      {role.description === null || role.description.length === 0 ? null : (
        <ClampedDescription text={role.description} />
      )}
    </div>
  );

  return (
    <div className="flex w-full flex-col gap-6">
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
        roleHeader={roleHeader}
      />
    </div>
  );
}
