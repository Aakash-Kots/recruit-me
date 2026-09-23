import { CheckCircle, Kanban } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { CreatePipelineForm } from "@/app/org/[orgSlug]/pipelines/components/create-pipeline-form";
import {
  PIPELINE_ROLE_LABELS,
  PIPELINE_STATUS_LABELS,
  PIPELINE_STATUS_TONES,
} from "@/lib/constants/pipelines";
import { AvatarSize } from "@/lib/enums/avatar";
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
import { Card } from "@/shadcn-components/card";
import { EmptyState } from "@/shared-components/empty-state";
import {
  ListBox,
  ListBoxHeader,
  ListBoxTabs,
} from "@/shared-components/list-box";
import { PageHeader } from "@/shared-components/page-header";
import { PipelineRoleAvatar } from "@/shared-components/pipeline-role-avatar";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PipelinesPanelProps = {
  orgSlug: string;
  /** Straight off the URL, so it is narrowed here rather than trusted. */
  rawStatus: string | undefined;
};

type PipelineCardProps = {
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

// The whole card is the link, so the name is a heading inside it rather than a
// second, nested link.
function PipelineCard({ orgSlug, pipeline }: PipelineCardProps) {
  return (
    <Link
      href={buildOrgPipelineRoute({ slug: orgSlug, pipelineId: pipeline.id })}
      className="focus-visible:ring-ring/50 cursor-pointer rounded-xl outline-none focus-visible:ring-[3px]"
    >
      <Card className="hover:border-primary/40 h-full gap-0 py-0 transition-colors">
        <div className="flex flex-1 items-start gap-4 p-4">
          <PipelineRoleAvatar role={pipeline.role} size={AvatarSize.Lg} />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h3 className="truncate font-semibold">{pipeline.name}</h3>
            <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm">
              <span>{PIPELINE_ROLE_LABELS[pipeline.role]}</span>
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
          </div>
        </div>
        <div className="text-muted-foreground border-t px-4 py-2.5 text-xs">
          {pluralize(pipeline.activeLeadCount, "active lead")} ·{" "}
          {pluralize(pipeline.stageCount, "stage")} · Created{" "}
          {formatCalendarDate(pipeline.createdAt)}
        </div>
      </Card>
    </Link>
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
        <div className="grid gap-4 p-4 md:grid-cols-2">
          {visible.map((pipeline) => (
            <PipelineCard
              key={pipeline.id}
              orgSlug={orgSlug}
              pipeline={pipeline}
            />
          ))}
        </div>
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
        <PipelineListBox
          orgSlug={orgSlug}
          pipelines={pipelines}
          selected={selected}
        />
      )}
    </div>
  );
}
