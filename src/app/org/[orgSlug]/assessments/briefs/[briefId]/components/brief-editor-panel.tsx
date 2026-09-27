import { notFound } from "next/navigation";
import { BriefSectionTabs } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/brief-section-tabs";
import { BriefStudio } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/brief-studio";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { BriefView } from "@/lib/enums/assessments";
import { OrgAssessmentsTab, OrgSection } from "@/lib/enums/organizations";
import { BriefNotFoundError } from "@/lib/errors/assessments";
import {
  buildOrgBriefRoute,
  buildOrgRoute,
  buildOrgTabRoute,
} from "@/lib/helpers/routes/build-org-route";
import { requireWorkspaceRole } from "@/server/organizations";
import { countBriefAssessments } from "@/server/services/assessment-briefs/count-brief-assessments";
import { listBriefRoles } from "@/server/services/assessment-briefs/list-brief-roles";
import { loadBrief } from "@/server/services/assessment-briefs/load-brief";
import { listRoles } from "@/server/services/roles/list-roles";
import { BreadcrumbTrailSetter } from "@/shared-components/breadcrumb-trail-setter";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefEditorPanelProps = {
  orgSlug: string;
  briefId: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Stricter than the read services on purpose: `loadBrief` stays member-level so
// issuing an assessment can read a brief, but authoring one is a manager's job;
// a member following a brief link lands on its Insights instead.
/** Gates access and loads the brief and its roles for the studio. */
export async function BriefEditorPanel({
  orgSlug,
  briefId,
}: BriefEditorPanelProps) {
  const briefsRoute = buildOrgTabRoute({
    slug: orgSlug,
    section: OrgSection.Assessments,
    tab: OrgAssessmentsTab.Briefs,
  });
  const workspace = await requireWorkspaceRole(
    orgSlug,
    ORGANIZATION_MANAGER_ROLES,
    buildOrgBriefRoute({ slug: orgSlug, briefId, view: BriefView.Insights }),
  );
  const scope = {
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
  };

  const [detail, sentCount, briefRoles, roles] = await Promise.all([
    loadBrief({ ...scope, briefId }).catch((error: unknown) => {
      if (error instanceof BriefNotFoundError) notFound();
      throw error;
    }),
    countBriefAssessments({ ...scope, briefId }),
    listBriefRoles({ ...scope, briefId }),
    listRoles(scope),
  ]);

  const briefRoleIds = new Set(
    briefRoles.map((entry) => entry.roleAssessment.roleId),
  );
  const availableRoles = roles
    .filter((role) => !briefRoleIds.has(role.id))
    .map((role) => ({ roleId: role.id, name: role.name }));

  return (
    <>
      <BreadcrumbTrailSetter
        items={[
          {
            label: "Assessments",
            href: buildOrgRoute({
              slug: orgSlug,
              section: OrgSection.Assessments,
            }),
          },
          { label: "Briefs", href: briefsRoute },
          { label: detail.brief.title, href: null },
        ]}
      />
      <BriefStudio
        organizationId={workspace.organizationId}
        workspaceName={workspace.organizationName}
        detail={detail}
        briefRoles={briefRoles}
        availableRoles={availableRoles}
        tabs={
          sentCount > 0 ? (
            <BriefSectionTabs
              orgSlug={orgSlug}
              briefId={briefId}
              sentCount={sentCount}
            />
          ) : undefined
        }
      />
    </>
  );
}
