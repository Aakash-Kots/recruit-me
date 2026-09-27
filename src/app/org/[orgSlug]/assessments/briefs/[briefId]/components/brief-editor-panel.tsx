import { notFound } from "next/navigation";
import { BriefEditor } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/brief-editor";
import { BriefEditorHeader } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/brief-editor-header";
import { BriefPreview } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/brief-preview";
import { BriefSectionTabs } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/brief-section-tabs";
import { EvalToggles } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/eval-toggles";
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
import { loadBrief } from "@/server/services/assessment-briefs/load-brief";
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
    buildOrgBriefRoute({ slug: orgSlug, briefId, view: BriefView.Insights }),
  );

  const [detail, sentCount] = await Promise.all([
    loadBrief({
      organizationId: workspace.organizationId,
      actorUserId: workspace.userId,
      briefId,
    }).catch((error: unknown) => {
      if (error instanceof BriefNotFoundError) notFound();
      throw error;
    }),
    countBriefAssessments({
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
        canChangeStatus
        tabs={
          <BriefSectionTabs orgSlug={orgSlug} briefId={briefId} sentCount={sentCount} />
        }
      />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <BriefEditor
            organizationId={workspace.organizationId}
            detail={detail}
          />

          <EvalToggles
            organizationId={workspace.organizationId}
            briefId={briefId}
            enabledEvals={detail.brief.enabledEvals}
          />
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
