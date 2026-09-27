import { notFound } from "next/navigation";
import { RoleAssessmentsEditor } from "@/app/org/[orgSlug]/roles/[roleId]/settings/components/role-assessments-editor";
import { RoleDetailsForm } from "@/app/org/[orgSlug]/roles/[roleId]/settings/components/role-details-form";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { OrgSection } from "@/lib/enums/organizations";
import { RoleNotFoundError } from "@/lib/errors/roles";
import {
  buildOrgRoleRoute,
  buildOrgRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { BreadcrumbItem } from "@/lib/types/breadcrumbs";
import { requireWorkspace } from "@/server/organizations";
import { loadRoleSettings } from "@/server/services/roles/load-role-settings";
import { BreadcrumbTrailSetter } from "@/shared-components/breadcrumb-trail-setter";
import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleSettingsPanelProps = {
  orgSlug: string;
  roleId: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Gates access and frames the forms that edit a role's details and its assessments. */
export async function RoleSettingsPanel({
  orgSlug,
  roleId,
}: RoleSettingsPanelProps) {
  const workspace = await requireWorkspace(orgSlug);

  const { role, roleAssessments, availableBriefs } = await loadRoleSettings({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
    roleId,
  }).catch((error: unknown) => {
    if (error instanceof RoleNotFoundError) notFound();
    throw error;
  });

  const breadcrumbs: BreadcrumbItem[] = [
    {
      label: "Roles",
      href: buildOrgRoute({ slug: orgSlug, section: OrgSection.Roles }),
    },
    {
      label: role.name,
      href: buildOrgRoleRoute({ slug: orgSlug, roleId }),
    },
    { label: "Settings", href: null },
  ];

  return (
    <div className="flex w-full flex-col gap-6">
      <BreadcrumbTrailSetter items={breadcrumbs} />
      <PageHeader title={role.name} meta="Role settings" />

      <RoleDetailsForm
        organizationId={workspace.organizationId}
        role={role}
      />

      {ORGANIZATION_MANAGER_ROLES.includes(workspace.role) ? (
        <RoleAssessmentsEditor
          canEdit
          orgSlug={orgSlug}
          organizationId={workspace.organizationId}
          roleId={roleId}
          roleAssessments={roleAssessments}
          availableBriefs={availableBriefs}
        />
      ) : (
        <RoleAssessmentsEditor
          canEdit={false}
          orgSlug={orgSlug}
          roleAssessments={roleAssessments}
        />
      )}
    </div>
  );
}
