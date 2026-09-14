import { notFound } from "next/navigation";
import { BriefEditor } from "@/app/org/[orgSlug]/briefs/[briefId]/components/brief-editor";
import { BriefEditorHeader } from "@/app/org/[orgSlug]/briefs/[briefId]/components/brief-editor-header";
import { BriefPreview } from "@/app/org/[orgSlug]/briefs/[briefId]/components/brief-preview";
import { RubricEditor } from "@/app/org/[orgSlug]/briefs/[briefId]/components/rubric-editor";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { OrgSection } from "@/lib/enums/organizations";
import { BriefNotFoundError } from "@/lib/errors/assessments";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import { requireWorkspaceRole } from "@/server/organizations";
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
// issuing an assessment can read a brief, but authoring one is a manager's job.
/** Gates access and frames the three things a brief is edited into. */
export async function BriefEditorPanel({
  orgSlug,
  briefId,
}: BriefEditorPanelProps) {
  const workspace = await requireWorkspaceRole(orgSlug, ORGANIZATION_MANAGER_ROLES);

  const detail = await loadBrief({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
    briefId,
  }).catch((error: unknown) => {
    if (error instanceof BriefNotFoundError) notFound();
    throw error;
  });

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <BreadcrumbTrailSetter
        items={[
          {
            label: "Briefs",
            href: buildOrgRoute({ slug: orgSlug, section: OrgSection.Briefs }),
          },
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
