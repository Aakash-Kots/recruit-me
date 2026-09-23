import { Kanban } from "@phosphor-icons/react/ssr";
import { CreatePipelineForm } from "@/app/org/[orgSlug]/pipelines/components/create-pipeline-form";
import { PipelineCardGrid } from "@/app/org/[orgSlug]/pipelines/components/pipeline-card-grid";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { requireWorkspace } from "@/server/organizations";
import { listPipelines } from "@/server/services/pipelines/list-pipelines";
import { EmptyState } from "@/shared-components/empty-state";
import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PipelinesPanelProps = {
  orgSlug: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The workspace's pipelines as searchable cards, with the way to add another. */
export async function PipelinesPanel({ orgSlug }: PipelinesPanelProps) {
  const workspace = await requireWorkspace(orgSlug);
  const pipelines = await listPipelines({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
  });

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        title="Pipelines"
        actions={
          <CreatePipelineForm
            organizationId={workspace.organizationId}
            orgSlug={orgSlug}
          />
        }
      />

      {pipelines.length === 0 ? (
        <EmptyState
          icon={Kanban}
          title="No pipelines yet"
          description="A pipeline is one role you are hiring for. Create one, then shortlist people into it from search."
          action={
            <CreatePipelineForm
              organizationId={workspace.organizationId}
              orgSlug={orgSlug}
            />
          }
          placement={EmptyStatePlacement.Standalone}
        />
      ) : (
        <PipelineCardGrid orgSlug={orgSlug} pipelines={pipelines} />
      )}
    </div>
  );
}
