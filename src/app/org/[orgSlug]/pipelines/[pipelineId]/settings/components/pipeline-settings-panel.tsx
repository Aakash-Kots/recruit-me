import { ArrowLeft } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PipelineDetailsForm } from "@/app/org/[orgSlug]/pipelines/[pipelineId]/settings/components/pipeline-details-form";
import { StageEditor } from "@/app/org/[orgSlug]/pipelines/[pipelineId]/settings/components/stage-editor";
import { PipelineNotFoundError } from "@/lib/errors/pipelines";
import { buildOrgPipelineRoute } from "@/lib/helpers/routes/build-org-route";
import { requireWorkspace } from "@/server/organizations";
import { loadPipelineSettings } from "@/server/services/pipelines/load-pipeline-settings";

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

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Link
          href={buildOrgPipelineRoute({ slug: orgSlug, pipelineId })}
          className="text-muted-foreground hover:text-foreground flex w-fit cursor-pointer items-center gap-1.5 text-sm transition-colors"
        >
          <ArrowLeft aria-hidden className="size-3.5" />
          Back to board
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">
          {settings.pipeline.name}
        </h1>
      </div>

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
