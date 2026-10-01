import { notFound } from "next/navigation";
import { AssessmentSetupWizard } from "@/app/org/[orgSlug]/components/assessment-setup-wizard";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { AssessmentSetupMode } from "@/lib/enums/assessments";
import { OrgSection } from "@/lib/enums/organizations";
import { RoleNotFoundError } from "@/lib/errors/roles";
import {
  buildOrgRoleRoute,
  buildOrgRoute,
} from "@/lib/helpers/routes/build-org-route";
import { requireWorkspaceRole } from "@/server/organizations";
import { listOrganizationAiKeys } from "@/server/services/organizations/list-organization-ai-keys";
import { loadRoleSettings } from "@/server/services/roles/load-role-settings";
import { BreadcrumbTrailSetter } from "@/shared-components/breadcrumb-trail-setter";
import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type NewRoleAssessmentPanelProps = {
  orgSlug: string;
  roleId: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Gates access to adding an assessment and frames the setup flow under the role's name. */
export async function NewRoleAssessmentPanel({
  orgSlug,
  roleId,
}: NewRoleAssessmentPanelProps) {
  const roleHref = buildOrgRoleRoute({ slug: orgSlug, roleId });
  const workspace = await requireWorkspaceRole(
    orgSlug,
    ORGANIZATION_MANAGER_ROLES,
    roleHref,
  );

  const [{ role }, heldAiKeys] = await Promise.all([
    loadRoleSettings({
      organizationId: workspace.organizationId,
      actorUserId: workspace.userId,
      roleId,
    }).catch((error: unknown) => {
      if (error instanceof RoleNotFoundError) notFound();
      throw error;
    }),
    listOrganizationAiKeys({ organizationId: workspace.organizationId }),
  ]);

  return (
    <div data-layout="fill" className="flex w-full flex-1 flex-col gap-6">
      <BreadcrumbTrailSetter
        items={[
          {
            label: "Roles",
            href: buildOrgRoute({ slug: orgSlug, section: OrgSection.Roles }),
          },
          { label: role.name, href: roleHref },
          { label: "New assessment", href: null },
        ]}
      />
      <PageHeader title="New assessment" meta={role.name} />

      <AssessmentSetupWizard
        mode={AssessmentSetupMode.Create}
        organizationId={workspace.organizationId}
        workspaceName={workspace.organizationName}
        orgSlug={orgSlug}
        roleId={roleId}
        cancelHref={roleHref}
        heldAiKeyProviders={heldAiKeys.map((entry) => entry.provider)}
        aiKeySettingsHref={buildOrgRoute({
          slug: orgSlug,
          section: OrgSection.Settings,
        })}
      />
    </div>
  );
}
