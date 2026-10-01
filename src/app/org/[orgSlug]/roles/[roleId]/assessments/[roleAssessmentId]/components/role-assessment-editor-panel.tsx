import { Archive } from "@phosphor-icons/react/ssr";
import { notFound } from "next/navigation";
import { AssessmentSetupWizard } from "@/app/org/[orgSlug]/components/assessment-setup-wizard";
import { RoleAssessmentEditorHeader } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/role-assessment-editor-header";
import { RoleAssessmentSectionTabs } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/role-assessment-section-tabs";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import {
  AssessmentSetupMode,
  RoleAssessmentStatus,
  RoleAssessmentView,
} from "@/lib/enums/assessments";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { OrgSection } from "@/lib/enums/organizations";
import { RoleAssessmentNotFoundError } from "@/lib/errors/roles";
import {
  buildOrgRoleAssessmentRoute,
  buildOrgRoleRoute,
  buildOrgRoute,
} from "@/lib/helpers/routes/build-org-route";
import { requireWorkspaceRole } from "@/server/organizations";
import { listOrganizationAiKeys } from "@/server/services/organizations/list-organization-ai-keys";
import { countRoleAssessmentAttempts } from "@/server/services/roles/count-role-assessment-attempts";
import { loadRoleAssessment } from "@/server/services/roles/load-role-assessment";
import { BreadcrumbTrailSetter } from "@/shared-components/breadcrumb-trail-setter";
import { EmptyState } from "@/shared-components/empty-state";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentEditorPanelProps = {
  orgSlug: string;
  roleId: string;
  roleAssessmentId: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Stricter than the read service on purpose: `loadRoleAssessment` stays
// member-level so issuing can read one, but authoring is a manager's job; a
// member following an editor link lands on its Candidates instead.
/** Gates access and opens one role assessment in the setup flow, whole, for editing. */
export async function RoleAssessmentEditorPanel({
  orgSlug,
  roleId,
  roleAssessmentId,
}: RoleAssessmentEditorPanelProps) {
  const workspace = await requireWorkspaceRole(
    orgSlug,
    ORGANIZATION_MANAGER_ROLES,
    buildOrgRoleAssessmentRoute({
      slug: orgSlug,
      roleId,
      roleAssessmentId,
      view: RoleAssessmentView.Candidates,
    }),
  );
  const scope = {
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
  };

  const [detail, sentCount, heldAiKeys] = await Promise.all([
    loadRoleAssessment({ ...scope, roleAssessmentId }).catch(
      (error: unknown) => {
        if (error instanceof RoleAssessmentNotFoundError) notFound();
        throw error;
      },
    ),
    countRoleAssessmentAttempts({ ...scope, roleAssessmentId }),
    listOrganizationAiKeys({ organizationId: workspace.organizationId }),
  ]);
  if (detail.roleAssessment.roleId !== roleId) notFound();
  const { roleAssessment } = detail;

  return (
    <div data-layout="fill" className="flex w-full flex-1 flex-col gap-6">
      <BreadcrumbTrailSetter
        items={[
          {
            label: "Roles",
            href: buildOrgRoute({ slug: orgSlug, section: OrgSection.Roles }),
          },
          {
            label: detail.roleName,
            href: buildOrgRoleRoute({ slug: orgSlug, roleId }),
          },
          { label: roleAssessment.title, href: null },
        ]}
      />
      <RoleAssessmentEditorHeader
        organizationId={workspace.organizationId}
        roleAssessment={roleAssessment}
        canChangeStatus
        hasPublishButton={false}
        tabs={
          <RoleAssessmentSectionTabs
            orgSlug={orgSlug}
            roleId={roleId}
            roleAssessmentId={roleAssessmentId}
            sentCount={sentCount}
            canEdit
          />
        }
      />

      {/* Saving refuses an archived assessment, so it is restored before it is edited. */}
      {roleAssessment.status === RoleAssessmentStatus.Archived ? (
        <EmptyState
          icon={Archive}
          title="This assessment is archived"
          description="Restore it as a draft from the ⋯ menu to edit it."
          placement={EmptyStatePlacement.Standalone}
        />
      ) : (
        <AssessmentSetupWizard
          mode={AssessmentSetupMode.Edit}
          organizationId={workspace.organizationId}
          workspaceName={workspace.organizationName}
          saved={detail}
          heldAiKeyProviders={heldAiKeys.map((entry) => entry.provider)}
          aiKeySettingsHref={buildOrgRoute({
            slug: orgSlug,
            section: OrgSection.Settings,
          })}
        />
      )}
    </div>
  );
}
