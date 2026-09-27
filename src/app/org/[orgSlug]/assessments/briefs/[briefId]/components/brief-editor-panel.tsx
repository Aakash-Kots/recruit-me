import { notFound } from "next/navigation";
import { BriefEditor } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/brief-editor";
import { BriefEditorHeader } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/brief-editor-header";
import { BriefIssuedList } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/brief-issued-list";
import { BriefPreview } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/brief-preview";
import { EvalToggles } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/eval-toggles";
import { RubricEditor } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/rubric-editor";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { OrgAssessmentsTab, OrgSection } from "@/lib/enums/organizations";
import { BriefNotFoundError } from "@/lib/errors/assessments";
import { buildOrgRoute, buildOrgTabRoute } from "@/lib/helpers/routes/build-org-route";
import { requireWorkspaceRole } from "@/server/organizations";
import { loadBrief } from "@/server/services/assessment-briefs/load-brief";
import { listOrganizationAssessments } from "@/server/services/assessments/list-organization-assessments";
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
// issuing an assessment can read a brief, but authoring one is a manager's job.
/** Gates access and frames the things a brief is edited into. */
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
    briefsRoute,
  );

  const [detail, issuedAssessments] = await Promise.all([
    loadBrief({
      organizationId: workspace.organizationId,
      actorUserId: workspace.userId,
      briefId,
    }).catch((error: unknown) => {
      if (error instanceof BriefNotFoundError) notFound();
      throw error;
    }),
    listOrganizationAssessments({
      organizationId: workspace.organizationId,
      actorUserId: workspace.userId,
      briefId,
    }),
  ]);

  return (
    <div className="flex w-full flex-col gap-6">
      <BreadcrumbTrailSetter
        items={[
          {
            label: "Assessments",
            href: buildOrgRoute({ slug: orgSlug, section: OrgSection.Assessments }),
          },
          { label: "Briefs", href: briefsRoute },
          { label: detail.brief.title, href: null },
        ]}
      />

      <BriefEditorHeader
        organizationId={workspace.organizationId}
        brief={detail.brief}
      />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <BriefEditor
            organizationId={workspace.organizationId}
            detail={detail}
          />

          {/* Remounted on a version bump: the criterion ids this editor holds
              are dead the moment an issued brief writes a new generation. */}
          <RubricEditor
            key={detail.brief.version}
            organizationId={workspace.organizationId}
            briefId={briefId}
            criteria={detail.criteria}
          />

          <EvalToggles
            organizationId={workspace.organizationId}
            briefId={briefId}
            enabledEvals={detail.brief.enabledEvals}
          />

          <BriefIssuedList orgSlug={orgSlug} assessments={issuedAssessments} />
        </div>

        <div className="min-w-0 lg:sticky lg:top-20">
          <BriefPreview
            workspaceName={workspace.organizationName}
            detail={detail}
          />
        </div>
      </div>
    </div>
  );
}
