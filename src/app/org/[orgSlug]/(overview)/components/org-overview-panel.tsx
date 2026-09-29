import { GetStartedBox } from "@/app/org/[orgSlug]/(overview)/components/get-started-box";
import { OpenRolesSection } from "@/app/org/[orgSlug]/(overview)/components/open-roles-section";
import { OverviewHeader } from "@/app/org/[orgSlug]/(overview)/components/overview-header";
import { WaitingOnCandidatesSection } from "@/app/org/[orgSlug]/(overview)/components/waiting-on-candidates-section";
import { YourMoveSection } from "@/app/org/[orgSlug]/(overview)/components/your-move-section";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { WorkspaceMilestone } from "@/lib/enums/onboarding";
import { RoleStatus } from "@/lib/enums/roles";
import { buildOverviewAttentionItems } from "@/lib/helpers/organizations/build-overview-attention-items";
import { buildOverviewRoleProgress } from "@/lib/helpers/organizations/build-overview-role-progress";
import { buildOverviewSetupSteps } from "@/lib/helpers/organizations/build-overview-setup-steps";
import { buildOverviewWaitingItems } from "@/lib/helpers/organizations/build-overview-waiting-items";
import { requireWorkspace } from "@/server/organizations";
import { listOrganizationAssessments } from "@/server/services/assessments/list-organization-assessments";
import { countActiveCandidates } from "@/server/services/candidates/count-active-candidates";
import { findWorkspaceSetupProgress } from "@/server/services/organizations/find-workspace-setup-progress";
import { listRoleAssessments } from "@/server/services/roles/list-role-assessments";
import { listRoles } from "@/server/services/roles/list-roles";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OrgOverviewPanelProps = {
  orgSlug: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Until the first assessment goes out every section reads empty, so the
// getting-started checklist replaces the whole page, header included.
/** The workspace overview: what is waiting on the team, what is waiting on candidates, and open roles; a getting-started checklist until the first assessment goes out. */
export async function OrgOverviewPanel({ orgSlug }: OrgOverviewPanelProps) {
  const workspace = await requireWorkspace(orgSlug);
  const scope = {
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
  };
  const [roles, assessments, activeCandidateCount, progress] =
    await Promise.all([
      listRoles(scope),
      listOrganizationAssessments(scope),
      countActiveCandidates(scope),
      findWorkspaceSetupProgress({ organizationId: workspace.organizationId }),
    ]);
  const isSetUp = progress.milestones.includes(
    WorkspaceMilestone.HasSentAssessment,
  );

  // Once set up, archived role assessments come too: their attempts still need
  // a role name and still count towards their role.
  const roleAssessments =
    roles.length === 0
      ? []
      : (
          await listRoleAssessments({
            ...scope,
            roleIds: roles.map((role) => role.id),
            includeArchived: isSetUp,
          })
        ).flatMap((entry) => entry.roleAssessments);

  if (!isSetUp) {
    return (
      <div className="flex w-full flex-col gap-6">
        <GetStartedBox
          organizationId={workspace.organizationId}
          organizationName={workspace.organizationName}
          orgSlug={orgSlug}
          steps={buildOverviewSetupSteps({
            progress,
            isManager: ORGANIZATION_MANAGER_ROLES.includes(workspace.role),
          })}
          roles={roles}
          roleAssessments={roleAssessments}
        />
      </div>
    );
  }

  const now = new Date();
  const roleNameById = new Map(roles.map((role) => [role.id, role.name]));
  const roleIdByRoleAssessmentId = new Map(
    roleAssessments.map((roleAssessment) => [roleAssessment.id, roleAssessment.roleId]),
  );
  const roleNameByRoleAssessmentId = new Map(
    roleAssessments.flatMap((roleAssessment) => {
      const roleName = roleNameById.get(roleAssessment.roleId);
      return roleName === undefined ? [] : [[roleAssessment.id, roleName] as const];
    }),
  );
  const attentionItems = buildOverviewAttentionItems({ assessments });
  const openRoles = roles.filter((role) => role.status === RoleStatus.Open);

  return (
    <div className="flex w-full flex-col gap-6">
      <OverviewHeader
        workspace={workspace}
        summary={{
          openRoleCount: openRoles.length,
          activeCandidateCount,
          waitingOnYouCount: attentionItems.length,
        }}
      />
      <YourMoveSection
        orgSlug={orgSlug}
        items={attentionItems}
        roleNameByRoleAssessmentId={roleNameByRoleAssessmentId}
        now={now}
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <WaitingOnCandidatesSection
          orgSlug={orgSlug}
          items={buildOverviewWaitingItems({ assessments })}
          roleNameByRoleAssessmentId={roleNameByRoleAssessmentId}
          now={now}
        />
        <OpenRolesSection
          organizationId={workspace.organizationId}
          orgSlug={orgSlug}
          openRoles={openRoles}
          progressByRoleId={buildOverviewRoleProgress({
            assessments,
            roleIdByRoleAssessmentId,
          })}
        />
      </div>
    </div>
  );
}
