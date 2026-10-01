import { notFound, redirect } from "next/navigation";
import { AssessmentSetupWizard } from "@/app/org/[orgSlug]/components/assessment-setup-wizard";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import {
  AssessmentSetupMode,
  RoleAssessmentSettingsOrigin,
  RoleAssessmentStatus,
  RoleAssessmentView,
} from "@/lib/enums/assessments";
import { OrgSection } from "@/lib/enums/organizations";
import { RoleAssessmentNotFoundError } from "@/lib/errors/roles";
import { readRoleAssessmentSettingsUrlState } from "@/lib/helpers/assessments/read-role-assessment-settings-url-state";
import {
  buildOrgRoleAssessmentRoute,
  buildOrgRoleRoute,
  buildOrgRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { RoleAssessmentSettingsRawSearchParams } from "@/lib/types/assessments";
import { requireWorkspaceRole } from "@/server/organizations";
import { listOrganizationAiKeys } from "@/server/services/organizations/list-organization-ai-keys";
import { loadRoleAssessment } from "@/server/services/roles/load-role-assessment";
import { BreadcrumbTrailSetter } from "@/shared-components/breadcrumb-trail-setter";
import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentSettingsPanelProps = {
  orgSlug: string;
  roleId: string;
  roleAssessmentId: string;
  searchParams: RoleAssessmentSettingsRawSearchParams;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Gated like the studio, since changing delivery is a manager's job. An archived
// assessment can't be changed, so its settings link lands back on the studio.
/** Gates access and loads one role assessment's delivery settings for the setup flow. */
export async function RoleAssessmentSettingsPanel({
  orgSlug,
  roleId,
  roleAssessmentId,
  searchParams,
}: RoleAssessmentSettingsPanelProps) {
  const workspace = await requireWorkspaceRole(
    orgSlug,
    ORGANIZATION_MANAGER_ROLES,
    buildOrgRoleAssessmentRoute({
      slug: orgSlug,
      roleId,
      roleAssessmentId,
      view: RoleAssessmentView.Insights,
    }),
  );

  const [detail, heldAiKeys] = await Promise.all([
    loadRoleAssessment({
      organizationId: workspace.organizationId,
      actorUserId: workspace.userId,
      roleAssessmentId,
    }).catch((error: unknown) => {
      if (error instanceof RoleAssessmentNotFoundError) notFound();
      throw error;
    }),
    listOrganizationAiKeys({ organizationId: workspace.organizationId }),
  ]);
  if (detail.roleAssessment.roleId !== roleId) notFound();

  const roleHref = buildOrgRoleRoute({ slug: orgSlug, roleId });
  const editorHref = buildOrgRoleAssessmentRoute({
    slug: orgSlug,
    roleId,
    roleAssessmentId,
  });
  if (detail.roleAssessment.status === RoleAssessmentStatus.Archived)
    redirect(editorHref);

  const { step, from } = readRoleAssessmentSettingsUrlState({
    ...searchParams,
    kind: detail.roleAssessment.settings.kind,
  });

  return (
    <div data-layout="fill" className="flex w-full flex-1 flex-col gap-6">
      <BreadcrumbTrailSetter
        items={[
          {
            label: "Roles",
            href: buildOrgRoute({ slug: orgSlug, section: OrgSection.Roles }),
          },
          { label: detail.roleName, href: roleHref },
          { label: detail.roleAssessment.title, href: editorHref },
          { label: "Settings", href: null },
        ]}
      />
      <PageHeader
        title={detail.roleAssessment.title}
        meta="Delivery settings"
      />

      <AssessmentSetupWizard
        mode={AssessmentSetupMode.Edit}
        organizationId={workspace.organizationId}
        roleAssessment={detail.roleAssessment}
        initialStep={step}
        returnHref={
          from === RoleAssessmentSettingsOrigin.Role ? roleHref : editorHref
        }
        heldAiKeyProviders={heldAiKeys.map((entry) => entry.provider)}
        aiKeySettingsHref={buildOrgRoute({
          slug: orgSlug,
          section: OrgSection.Settings,
        })}
      />
    </div>
  );
}
