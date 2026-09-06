import { ArrowLeft } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BriefEditor } from "@/app/org/[orgSlug]/briefs/[briefId]/components/brief-editor";
import { BriefPreview } from "@/app/org/[orgSlug]/briefs/[briefId]/components/brief-preview";
import { BriefStatusControl } from "@/app/org/[orgSlug]/briefs/[briefId]/components/brief-status-control";
import { RubricEditor } from "@/app/org/[orgSlug]/briefs/[briefId]/components/rubric-editor";
import { ASSESSMENT_BRIEF_STATUS_LABELS } from "@/lib/constants/assessments";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { OrgSection } from "@/lib/enums/organizations";
import { BriefNotFoundError } from "@/lib/errors/assessments";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import { Badge } from "@/shadcn-components/badge";
import { requireWorkspaceRole } from "@/server/organizations";
import { loadBrief } from "@/server/services/assessment-briefs/load-brief";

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
      <div className="flex flex-col gap-3">
        <Link
          href={buildOrgRoute({ slug: orgSlug, section: OrgSection.Briefs })}
          className="text-muted-foreground hover:text-foreground flex w-fit cursor-pointer items-center gap-1.5 text-sm transition-colors"
        >
          <ArrowLeft aria-hidden className="size-3.5" />
          Back to briefs
        </Link>

        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">
            {detail.brief.title}
          </h1>
          <Badge variant="secondary">
            {ASSESSMENT_BRIEF_STATUS_LABELS[detail.brief.status]}
          </Badge>
          <span className="text-muted-foreground font-mono text-xs">
            v{detail.brief.version}
          </span>
        </div>

        <BriefStatusControl
          organizationId={workspace.organizationId}
          briefId={briefId}
          status={detail.brief.status}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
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

        <div className="lg:sticky lg:top-20 lg:self-start">
          <BriefPreview
            workspaceName={workspace.organizationName}
            detail={detail}
          />
        </div>
      </div>
    </div>
  );
}
