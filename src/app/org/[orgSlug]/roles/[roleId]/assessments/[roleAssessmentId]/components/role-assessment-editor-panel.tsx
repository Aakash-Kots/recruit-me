import { notFound } from "next/navigation";
import { RoleAssessmentSectionTabs } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/role-assessment-section-tabs";
import { RoleAssessmentStudio } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/role-assessment-studio";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { RoleAssessmentView } from "@/lib/enums/assessments";
import { OrgSection } from "@/lib/enums/organizations";
import { RoleAssessmentNotFoundError } from "@/lib/errors/roles";
import {
  buildOrgRoleAssessmentRoute,
  buildOrgRoleRoute,
  buildOrgRoute,
} from "@/lib/helpers/routes/build-org-route";
import { requireWorkspaceRole } from "@/server/organizations";
import { countRoleAssessmentAttempts } from "@/server/services/roles/count-role-assessment-attempts";
import { loadRoleAssessment } from "@/server/services/roles/load-role-assessment";
import { BreadcrumbTrailSetter } from "@/shared-components/breadcrumb-trail-setter";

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
// member following an editor link lands on its Insights instead.
/** Gates access and loads one role assessment for the studio. */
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
      view: RoleAssessmentView.Insights,
    }),
  );
  const scope = {
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
  };

  const [detail, sentCount] = await Promise.all([
    loadRoleAssessment({ ...scope, roleAssessmentId }).catch((error: unknown) => {
      if (error instanceof RoleAssessmentNotFoundError) notFound();
      throw error;
    }),
    countRoleAssessmentAttempts({ ...scope, roleAssessmentId }),
  ]);
  if (detail.roleAssessment.roleId !== roleId) notFound();

  return (
    <>
      <BreadcrumbTrailSetter
        items={[
          {
            label: "Roles",
            href: buildOrgRoute({ slug: orgSlug, section: OrgSection.Roles }),
          },
          { label: detail.roleName, href: buildOrgRoleRoute({ slug: orgSlug, roleId }) },
          { label: detail.roleAssessment.title, href: null },
        ]}
      />
      <RoleAssessmentStudio
        organizationId={workspace.organizationId}
        orgSlug={orgSlug}
        workspaceName={workspace.organizationName}
        detail={detail}
        tabs={
          sentCount > 0 ? (
            <RoleAssessmentSectionTabs
              orgSlug={orgSlug}
              roleId={roleId}
              roleAssessmentId={roleAssessmentId}
              sentCount={sentCount}
            />
          ) : undefined
        }
      />
    </>
  );
}
