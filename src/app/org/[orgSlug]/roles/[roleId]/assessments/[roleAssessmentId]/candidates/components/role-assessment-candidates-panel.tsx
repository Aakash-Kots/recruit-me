import { notFound } from "next/navigation";
import { RoleAssessmentCandidateList } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/candidates/components/role-assessment-candidate-list";
import { RoleAssessmentEditorHeader } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/role-assessment-editor-header";
import { RoleAssessmentSectionTabs } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/role-assessment-section-tabs";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { AssessmentKind } from "@/lib/enums/assessments";
import { OrgSection } from "@/lib/enums/organizations";
import {
  RoleAssessmentNotFoundError,
  RoleNotFoundError,
} from "@/lib/errors/roles";
import {
  buildOrgRoleRoute,
  buildOrgRoute,
} from "@/lib/helpers/routes/build-org-route";
import { requireWorkspace } from "@/server/organizations";
import { loadRoleAssessmentCohort } from "@/server/services/ranking/load-role-assessment-cohort";
import { countRoleAssessmentAttempts } from "@/server/services/roles/count-role-assessment-attempts";
import { loadRoleAssessment } from "@/server/services/roles/load-role-assessment";
import { loadRoleGrid } from "@/server/services/roles/load-role-grid";
import { BreadcrumbTrailSetter } from "@/shared-components/breadcrumb-trail-setter";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentCandidatesPanelProps = {
  orgSlug: string;
  roleId: string;
  roleAssessmentId: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The assessment is loaded on its own rather than picked from the grid: the grid
// drops an archived assessment nobody was sent, and its page must still open.
/** Gates access and loads one role assessment with every candidate on its role. */
export async function RoleAssessmentCandidatesPanel({
  orgSlug,
  roleId,
  roleAssessmentId,
}: RoleAssessmentCandidatesPanelProps) {
  const workspace = await requireWorkspace(orgSlug);
  const isManager = ORGANIZATION_MANAGER_ROLES.includes(workspace.role);
  const scope = {
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
  };

  // The cohort loads alongside the rest rather than after the kind is known;
  // a simulation's is dropped, since it has no Code or Steering run to rank on.
  const [detail, grid, sentCount, submittedCohort] = await Promise.all([
    loadRoleAssessment({ ...scope, roleAssessmentId }).catch(
      (error: unknown) => {
        if (error instanceof RoleAssessmentNotFoundError) notFound();
        throw error;
      },
    ),
    loadRoleGrid({ ...scope, roleId }).catch((error: unknown) => {
      if (error instanceof RoleNotFoundError) notFound();
      throw error;
    }),
    countRoleAssessmentAttempts({ ...scope, roleAssessmentId }),
    loadRoleAssessmentCohort({ ...scope, roleAssessmentId }),
  ]);
  if (detail.roleAssessment.roleId !== roleId) notFound();
  const cohort =
    detail.roleAssessment.settings.kind === AssessmentKind.Code
      ? submittedCohort
      : null;

  return (
    <div className="flex w-full flex-col gap-6">
      <BreadcrumbTrailSetter
        items={[
          {
            label: "Roles",
            href: buildOrgRoute({ slug: orgSlug, section: OrgSection.Roles }),
          },
          {
            label: grid.role.name,
            href: buildOrgRoleRoute({ slug: orgSlug, roleId }),
          },
          { label: detail.roleAssessment.title, href: null },
        ]}
      />

      <RoleAssessmentEditorHeader
        organizationId={workspace.organizationId}
        roleAssessment={detail.roleAssessment}
        canChangeStatus={isManager}
        hasPublishButton
        tabs={
          <RoleAssessmentSectionTabs
            orgSlug={orgSlug}
            roleId={roleId}
            roleAssessmentId={roleAssessmentId}
            sentCount={sentCount}
            canEdit={isManager}
          />
        }
      />

      <RoleAssessmentCandidateList
        organizationId={workspace.organizationId}
        orgSlug={orgSlug}
        roleName={grid.role.name}
        roleStatus={grid.role.status}
        roleAssessment={detail.roleAssessment}
        candidates={grid.candidates}
        cohort={cohort}
        searchHref={buildOrgRoute({
          slug: orgSlug,
          section: OrgSection.Search,
        })}
        canManage={isManager}
      />
    </div>
  );
}
