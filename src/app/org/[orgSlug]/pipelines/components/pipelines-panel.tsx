import { Kanban } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { CreatePipelineForm } from "@/app/org/[orgSlug]/pipelines/components/create-pipeline-form";
import { PipelineStatus } from "@/lib/enums/pipelines";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { buildOrgPipelineRoute } from "@/lib/helpers/routes/build-org-route";
import type { PipelineSummary } from "@/lib/types/pipelines";
import { Card, CardContent } from "@/shadcn-components/card";
import { requireWorkspace } from "@/server/organizations";
import { listPipelines } from "@/server/services/pipelines/list-pipelines";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PipelinesPanelProps = {
  orgSlug: string;
};

type PipelineCardProps = {
  orgSlug: string;
  pipeline: PipelineSummary;
};

type PipelineGroupProps = {
  orgSlug: string;
  title: string;
  pipelines: PipelineSummary[];
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function PipelineCard({ orgSlug, pipeline }: PipelineCardProps) {
  return (
    <Link
      href={buildOrgPipelineRoute({ slug: orgSlug, pipelineId: pipeline.id })}
      className="cursor-pointer"
    >
      <Card className="hover:border-primary/40 transition-colors">
        <CardContent className="flex flex-col gap-1.5">
          <span className="font-medium">{pipeline.name}</span>
          {pipeline.description === null ? null : (
            <p className="text-muted-foreground text-sm text-pretty">
              {pipeline.description}
            </p>
          )}
          <span className="text-muted-foreground font-mono text-xs">
            {pluralize(pipeline.stageCount, "stage")} ·{" "}
            {pluralize(pipeline.activeLeadCount, "active lead")}
          </span>
        </CardContent>
      </Card>
    </Link>
  );
}

function PipelineGroup({ orgSlug, title, pipelines }: PipelineGroupProps) {
  if (pipelines.length === 0) return null;

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-muted-foreground text-sm font-medium">{title}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {pipelines.map((pipeline) => (
          <PipelineCard
            key={pipeline.id}
            orgSlug={orgSlug}
            pipeline={pipeline}
          />
        ))}
      </div>
    </section>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The workspace's pipelines, open ones first, with the way to add another. */
export async function PipelinesPanel({ orgSlug }: PipelinesPanelProps) {
  const workspace = await requireWorkspace(orgSlug);
  const pipelines = await listPipelines({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
  });

  const open = pipelines.filter(
    (pipeline) => pipeline.status === PipelineStatus.Open,
  );
  const closed = pipelines.filter(
    (pipeline) => pipeline.status === PipelineStatus.Closed,
  );

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Pipelines</h1>
        <CreatePipelineForm
          organizationId={workspace.organizationId}
          orgSlug={orgSlug}
        />
      </div>

      {pipelines.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
            <Kanban aria-hidden className="text-muted-foreground size-6" />
            <p className="text-sm font-medium">No pipelines yet</p>
            <p className="text-muted-foreground max-w-sm text-sm text-pretty">
              A pipeline is one role you are hiring for. Create one, then
              shortlist people into it from search.
            </p>
          </CardContent>
        </Card>
      ) : null}

      <PipelineGroup orgSlug={orgSlug} title="Open" pipelines={open} />
      <PipelineGroup orgSlug={orgSlug} title="Closed" pipelines={closed} />
    </div>
  );
}
