import { ArrowLeft, Gear } from "@phosphor-icons/react/ssr";
import { notFound } from "next/navigation";
import Link from "next/link";
import { PipelineBoard } from "@/app/org/[orgSlug]/pipelines/[pipelineId]/components/pipeline-board";
import { OrgSection } from "@/lib/enums/organizations";
import { PipelineView } from "@/lib/enums/pipelines";
import { PipelineNotFoundError } from "@/lib/errors/pipelines";
import { pluralize } from "@/lib/helpers/common/pluralize";
import {
  buildOrgPipelineRoute,
  buildOrgRoute,
} from "@/lib/helpers/routes/build-org-route";
import { Button } from "@/shadcn-components/button";
import { requireWorkspace } from "@/server/organizations";
import { loadPipelineBoard } from "@/server/services/pipelines/load-pipeline-board";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PipelineBoardPanelProps = {
  orgSlug: string;
  pipelineId: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Gates access, reads the board, and frames it with its own navigation. */
export async function PipelineBoardPanel({
  orgSlug,
  pipelineId,
}: PipelineBoardPanelProps) {
  const workspace = await requireWorkspace(orgSlug);

  // A pipeline of another workspace and one that never existed are the same
  // answer here, which is what keeps an id from leaking a workspace's contents.
  const board = await loadPipelineBoard({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
    pipelineId,
    now: new Date(),
  }).catch((error: unknown) => {
    if (error instanceof PipelineNotFoundError) notFound();
    throw error;
  });

  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Link
          href={buildOrgRoute({ slug: orgSlug, section: OrgSection.Pipelines })}
          className="text-muted-foreground hover:text-foreground flex w-fit cursor-pointer items-center gap-1.5 text-sm transition-colors"
        >
          <ArrowLeft aria-hidden className="size-3.5" />
          All pipelines
        </Link>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-semibold tracking-tight">
              {board.pipeline.name}
            </h1>
            <span className="text-muted-foreground font-mono text-xs">
              {pluralize(board.pipeline.activeLeadCount, "active lead")}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link
                href={buildOrgPipelineRoute({
                  slug: orgSlug,
                  pipelineId,
                  view: PipelineView.Closed,
                })}
                className="cursor-pointer"
              >
                Closed
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link
                href={buildOrgPipelineRoute({
                  slug: orgSlug,
                  pipelineId,
                  view: PipelineView.Settings,
                })}
                className="cursor-pointer"
              >
                <Gear aria-hidden />
                Settings
              </Link>
            </Button>
          </div>
        </div>
      </div>

      <PipelineBoard
        organizationId={workspace.organizationId}
        orgSlug={orgSlug}
        stages={board.stages}
      />
    </div>
  );
}
