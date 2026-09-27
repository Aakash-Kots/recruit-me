import { notFound } from "next/navigation";
import { RoleDetailsForm } from "@/app/org/[orgSlug]/roles/[roleId]/settings/components/role-details-form";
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

/** Gates access and frames the form that edits a role's details. */
export async function RoleSettingsPanel({
  orgSlug,
  roleId,
}: RoleSettingsPanelProps) {
  const workspace = await requireWorkspace(orgSlug);

  const role = await loadRoleSettings({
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
    </div>
  );
}
