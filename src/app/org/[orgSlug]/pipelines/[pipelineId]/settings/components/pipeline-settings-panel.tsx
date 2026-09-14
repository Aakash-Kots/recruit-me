import { notFound } from "next/navigation";
import { PipelineDetailsForm } from "@/app/org/[orgSlug]/pipelines/[pipelineId]/settings/components/pipeline-details-form";
import { StageEditor } from "@/app/org/[orgSlug]/pipelines/[pipelineId]/settings/components/stage-editor";
import { OrgSection } from "@/lib/enums/organizations";
import { PipelineNotFoundError } from "@/lib/errors/pipelines";
import {
  buildOrgPipelineRoute,
  buildOrgRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { BreadcrumbItem } from "@/lib/types/breadcrumbs";
import { requireWorkspace } from "@/server/organizations";
import { loadPipelineSettings } from "@/server/services/pipelines/load-pipeline-settings";
import { BreadcrumbTrailSetter } from "@/shared-components/breadcrumb-trail-setter";
import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PipelineSettingsPanelProps = {
  orgSlug: string;
  pipelineId: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Gates access and frames the two things a pipeline can be edited into. */
export async function PipelineSettingsPanel({
  orgSlug,
  pipelineId,
}: PipelineSettingsPanelProps) {
  const workspace = await requireWorkspace(orgSlug);

  const settings = await loadPipelineSettings({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
    pipelineId,
  }).catch((error: unknown) => {
    if (error instanceof PipelineNotFoundError) notFound();
    throw error;
  });

  const breadcrumbs: BreadcrumbItem[] = [
    {
      label: "Pipelines",
      href: buildOrgRoute({ slug: orgSlug, section: OrgSection.Pipelines }),
    },
    {
      label: settings.pipeline.name,
      href: buildOrgPipelineRoute({ slug: orgSlug, pipelineId }),
    },
    { label: "Settings", href: null },
  ];

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <BreadcrumbTrailSetter items={breadcrumbs} />
      <PageHeader title={settings.pipeline.name} meta="Pipeline settings" />

      <PipelineDetailsForm
        organizationId={workspace.organizationId}
        pipeline={settings.pipeline}
      />

      <StageEditor
        organizationId={workspace.organizationId}
        pipelineId={pipelineId}
        stages={settings.stages}
      />
    </div>
  );
}
