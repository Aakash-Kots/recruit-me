import { AttentionBox } from "@/app/org/[orgSlug]/(overview)/components/attention-box";
import { GetStartedBox } from "@/app/org/[orgSlug]/(overview)/components/get-started-box";
import { OpenRolesBox } from "@/app/org/[orgSlug]/(overview)/components/open-roles-box";
import { OverviewHeader } from "@/app/org/[orgSlug]/(overview)/components/overview-header";
import { OverviewStats } from "@/app/org/[orgSlug]/(overview)/components/overview-stats";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { GithubInstallationStatus } from "@/lib/enums/github-app";
import { buildOverviewAttentionItems } from "@/lib/helpers/organizations/build-overview-attention-items";
import { buildOverviewSetupSteps } from "@/lib/helpers/organizations/build-overview-setup-steps";
import { buildOverviewStats } from "@/lib/helpers/organizations/build-overview-stats";
import { requireWorkspace } from "@/server/organizations";
import { listOrganizationAssessments } from "@/server/services/assessments/list-organization-assessments";
import { countActiveCandidates } from "@/server/services/candidates/count-active-candidates";
import { findGithubInstallation } from "@/server/services/github-app/find-installation";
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

// Until the first assessment goes out the stats and attention list can only
// read zero, so a getting-started checklist takes the whole page, header and
// all: its first step already creates a role.
/** The workspace overview: headline numbers, what is waiting on the team, and open roles; a getting-started checklist until the first assessment goes out. */
export async function OrgOverviewPanel({ orgSlug }: OrgOverviewPanelProps) {
  const workspace = await requireWorkspace(orgSlug);
  const scope = {
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
  };
  const [roles, assessments, activeCandidateCount, githubInstallation] =
    await Promise.all([
      listRoles(scope),
      listOrganizationAssessments(scope),
      countActiveCandidates(scope),
      findGithubInstallation({ organizationId: workspace.organizationId }),
    ]);
  const isSetUp = assessments.length > 0;

  const roleAssessments =
    isSetUp || roles.length === 0
      ? []
      : (
          await listRoleAssessments({
            ...scope,
            roleIds: roles.map((role) => role.id),
          })
        ).flatMap((entry) => entry.roleAssessments);
  const isGithubConnected =
    githubInstallation?.status === GithubInstallationStatus.Active;

  if (!isSetUp) {
    return (
      <div className="flex w-full flex-col gap-6">
        <GetStartedBox
          organizationId={workspace.organizationId}
          organizationName={workspace.organizationName}
          orgSlug={orgSlug}
          steps={buildOverviewSetupSteps({
            hasRole: roles.length > 0,
            hasActiveRoleAssessment: roleAssessments.some(
              (roleAssessment) =>
                roleAssessment.status === RoleAssessmentStatus.Active,
            ),
            isGithubConnected,
            hasSentAssessment: false,
            isManager: ORGANIZATION_MANAGER_ROLES.includes(workspace.role),
          })}
          roles={roles}
          roleAssessments={roleAssessments}
        />
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col gap-6">
      <OverviewHeader workspace={workspace} />
      <OverviewStats
        stats={buildOverviewStats({ activeCandidateCount, assessments })}
      />
      <AttentionBox
        orgSlug={orgSlug}
        items={buildOverviewAttentionItems({ assessments })}
      />
      <OpenRolesBox
        organizationId={workspace.organizationId}
        orgSlug={orgSlug}
        roles={roles}
      />
    </div>
  );
}
