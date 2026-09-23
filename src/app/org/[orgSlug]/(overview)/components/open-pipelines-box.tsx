import { Kanban } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { CreatePipelineForm } from "@/app/org/[orgSlug]/pipelines/components/create-pipeline-form";
import { OVERVIEW_OPEN_PIPELINES_LIMIT } from "@/lib/constants/organizations";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { OrgSection } from "@/lib/enums/organizations";
import { PipelineStatus } from "@/lib/enums/pipelines";
import { pluralize } from "@/lib/helpers/common/pluralize";
import {
  buildOrgPipelineRoute,
  buildOrgRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { PipelineSummary } from "@/lib/types/pipelines";
import { Button } from "@/shadcn-components/button";
import { EmptyState } from "@/shared-components/empty-state";
import {
  ListBox,
  ListBoxHeader,
  ListBoxRow,
  ListBoxRows,
} from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OpenPipelinesBoxProps = {
  organizationId: string;
  orgSlug: string;
  /** Every pipeline in the workspace, newest first; closed ones are dropped here. */
  pipelines: PipelineSummary[];
};

type OpenPipelineRowProps = {
  orgSlug: string;
  pipeline: PipelineSummary;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function OpenPipelineRow({ orgSlug, pipeline }: OpenPipelineRowProps) {
  return (
    <ListBoxRow isInteractive>
      <Kanban aria-hidden className="text-muted-foreground size-4 shrink-0" />
      <Link
        href={buildOrgPipelineRoute({ slug: orgSlug, pipelineId: pipeline.id })}
        className="hover:text-primary focus-visible:ring-ring/50 min-w-0 flex-1 cursor-pointer truncate rounded-sm font-semibold outline-none focus-visible:ring-[3px]"
      >
        {pipeline.name}
      </Link>
      <span className="text-muted-foreground shrink-0 text-xs">
        {pluralize(pipeline.activeLeadCount, "active lead")} ·{" "}
        {pluralize(pipeline.stageCount, "stage")}
      </span>
    </ListBoxRow>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The workspace's most recent open pipelines, with a way through to all of them. */
export function OpenPipelinesBox({
  organizationId,
  orgSlug,
  pipelines,
}: OpenPipelinesBoxProps) {
  const open = pipelines.filter(
    (pipeline) => pipeline.status === PipelineStatus.Open,
  );

  return (
    <ListBox>
      <ListBoxHeader
        variant={ListBoxHeaderVariant.Title}
        title="Open pipelines"
        count={open.length}
        actions={
          <Button asChild variant="ghost" size="sm" className="cursor-pointer">
            <Link href={buildOrgRoute({ slug: orgSlug, section: OrgSection.Pipelines })}>
              View all
            </Link>
          </Button>
        }
      />

      {open.length === 0 ? (
        <EmptyState
          icon={Kanban}
          title="No open pipelines"
          description="A pipeline is one role you are hiring for. Start one to move candidates through its stages."
          action={
            <CreatePipelineForm organizationId={organizationId} orgSlug={orgSlug} />
          }
          placement={EmptyStatePlacement.InBox}
        />
      ) : (
        <ListBoxRows>
          {open.slice(0, OVERVIEW_OPEN_PIPELINES_LIMIT).map((pipeline) => (
            <OpenPipelineRow key={pipeline.id} orgSlug={orgSlug} pipeline={pipeline} />
          ))}
        </ListBoxRows>
      )}
    </ListBox>
  );
}
