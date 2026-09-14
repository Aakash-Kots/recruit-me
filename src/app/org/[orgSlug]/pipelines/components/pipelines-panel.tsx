import { CheckCircle, Kanban } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { CreatePipelineForm } from "@/app/org/[orgSlug]/pipelines/components/create-pipeline-form";
import {
  PIPELINE_STATUS_LABELS,
  PIPELINE_STATUS_TONES,
} from "@/lib/constants/pipelines";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { ListBoxHeaderVariant, ListBoxTabKind } from "@/lib/enums/list-box";
import { OrgSection } from "@/lib/enums/organizations";
import { PipelineStatus } from "@/lib/enums/pipelines";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { toPipelineStatus } from "@/lib/helpers/pipelines/to-pipeline-status";
import {
  buildOrgPipelineRoute,
  buildOrgRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { PipelineSummary } from "@/lib/types/pipelines";
import { requireWorkspace } from "@/server/organizations";
import { listPipelines } from "@/server/services/pipelines/list-pipelines";
import { EmptyState } from "@/shared-components/empty-state";
import {
  ListBox,
  ListBoxHeader,
  ListBoxRow,
  ListBoxRows,
  ListBoxTabs,
} from "@/shared-components/list-box";
import { PageHeader } from "@/shared-components/page-header";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PipelinesPanelProps = {
  orgSlug: string;
  /** Straight off the URL, so it is narrowed here rather than trusted. */
  rawStatus: string | undefined;
};

type PipelineRowProps = {
  orgSlug: string;
  pipeline: PipelineSummary;
};

type PipelineListBoxProps = {
  orgSlug: string;
  pipelines: PipelineSummary[];
  selected: PipelineStatus;
};

type EmptyTabCopy = {
  title: string;
  description: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EMPTY_TAB_COPY: Record<PipelineStatus, EmptyTabCopy> = {
  [PipelineStatus.Open]: {
    title: "No open pipelines",
    description:
      "Every pipeline here is closed. Reopen one from its settings, or start a new one.",
  },
  [PipelineStatus.Closed]: {
    title: "No closed pipelines",
    description: "Pipelines you close from their settings are listed here.",
  },
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function PipelineRow({ orgSlug, pipeline }: PipelineRowProps) {
  return (
    <ListBoxRow isInteractive>
      <Kanban aria-hidden className="text-muted-foreground size-4 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={buildOrgPipelineRoute({
              slug: orgSlug,
              pipelineId: pipeline.id,
            })}
            className="hover:text-primary focus-visible:ring-ring/50 cursor-pointer truncate rounded-sm font-semibold outline-none focus-visible:ring-[3px]"
          >
            {pipeline.name}
          </Link>
          <StatusLabel
            tone={PIPELINE_STATUS_TONES[pipeline.status]}
            label={PIPELINE_STATUS_LABELS[pipeline.status]}
          />
        </div>
        {pipeline.description === null ? null : (
          <p className="text-muted-foreground line-clamp-2 text-sm text-pretty">
            {pipeline.description}
          </p>
        )}
        <span className="text-muted-foreground text-xs">
          {pluralize(pipeline.activeLeadCount, "active lead")} ·{" "}
          {pluralize(pipeline.stageCount, "stage")} · Created{" "}
          {formatCalendarDate(pipeline.createdAt)}
        </span>
      </div>
    </ListBoxRow>
  );
}

// Both counts come from the one list already loaded, so switching tabs is a
// filter over it rather than another read.
function PipelineListBox({
  orgSlug,
  pipelines,
  selected,
}: PipelineListBoxProps) {
  const route = buildOrgRoute({ slug: orgSlug, section: OrgSection.Pipelines });
  const visible = pipelines.filter((pipeline) => pipeline.status === selected);
  const countOf = (status: PipelineStatus) =>
    pipelines.filter((pipeline) => pipeline.status === status).length;

  return (
    <ListBox>
      <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
        <ListBoxTabs
          items={[
            {
              kind: ListBoxTabKind.Link,
              label: PIPELINE_STATUS_LABELS[PipelineStatus.Open],
              count: countOf(PipelineStatus.Open),
              href: route,
              isActive: selected === PipelineStatus.Open,
              icon: Kanban,
            },
            {
              kind: ListBoxTabKind.Link,
              label: PIPELINE_STATUS_LABELS[PipelineStatus.Closed],
              count: countOf(PipelineStatus.Closed),
              href: `${route}?status=${PipelineStatus.Closed}`,
              isActive: selected === PipelineStatus.Closed,
              icon: CheckCircle,
            },
          ]}
        />
      </ListBoxHeader>

      {visible.length === 0 ? (
        <EmptyState
          icon={Kanban}
          title={EMPTY_TAB_COPY[selected].title}
          description={EMPTY_TAB_COPY[selected].description}
          placement={EmptyStatePlacement.InBox}
        />
      ) : (
        <ListBoxRows>
          {visible.map((pipeline) => (
            <PipelineRow
              key={pipeline.id}
              orgSlug={orgSlug}
              pipeline={pipeline}
            />
          ))}
        </ListBoxRows>
      )}
    </ListBox>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The workspace's pipelines, filtered to open or closed, with the way to add another. */
export async function PipelinesPanel({
  orgSlug,
  rawStatus,
}: PipelinesPanelProps) {
  const workspace = await requireWorkspace(orgSlug);
  const pipelines = await listPipelines({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
  });

  // An unrecognised status falls back to Open rather than an error page, so a
  // stale link still lands somewhere useful.
  const selected = toPipelineStatus(rawStatus ?? "");

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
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
        <PipelineListBox
          orgSlug={orgSlug}
          pipelines={pipelines}
          selected={selected}
        />
      )}
    </div>
  );
}
