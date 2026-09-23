"use client";

import { MagnifyingGlass } from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";
import {
  PIPELINE_ROLE_LABELS,
  PIPELINE_STATUS_LABELS,
  PIPELINE_STATUS_TONES,
} from "@/lib/constants/pipelines";
import { AvatarSize } from "@/lib/enums/avatar";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { PipelineStatus } from "@/lib/enums/pipelines";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { buildOrgPipelineRoute } from "@/lib/helpers/routes/build-org-route";
import type { PipelineSummary } from "@/lib/types/pipelines";
import { Card } from "@/shadcn-components/card";
import { Input } from "@/shadcn-components/input";
import { EmptyState } from "@/shared-components/empty-state";
import { PipelineRoleAvatar } from "@/shared-components/pipeline-role-avatar";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PipelineCardGridProps = {
  orgSlug: string;
  pipelines: PipelineSummary[];
};

type PipelineCardProps = {
  orgSlug: string;
  pipeline: PipelineSummary;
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

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Open pipelines lead and closed ones trail, each keeping the newest-first order
// they were loaded in, so closing one moves it out of the way without a tab.
/** Every pipeline as a card, narrowed by a search over name, description and role. */
export function PipelineCardGrid({
  orgSlug,
  pipelines,
}: PipelineCardGridProps) {
  const [query, setQuery] = useState("");

  const normalizedQuery = query.trim().toLowerCase();
  const visible = pipelines
    .filter((pipeline) =>
      [
        pipeline.name,
        pipeline.description ?? "",
        PIPELINE_ROLE_LABELS[pipeline.role],
      ]
        .join(" ")
        .toLowerCase()
        .includes(normalizedQuery),
    )
    .toSorted(
      (first, second) =>
        Number(first.status === PipelineStatus.Closed) -
        Number(second.status === PipelineStatus.Closed),
    );

  return (
    <div className="flex flex-col gap-4">
      <div className="relative max-w-md">
        <MagnifyingGlass
          aria-hidden
          className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
        />
        <Input
          type="search"
          value={query}
          placeholder="Search pipelines"
          aria-label="Search pipelines"
          className="pl-9"
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={MagnifyingGlass}
          title="No matching pipelines"
          description="Nothing matches that search. Try a different name or role."
          placement={EmptyStatePlacement.Standalone}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visible.map((pipeline) => (
            <PipelineCard
              key={pipeline.id}
              orgSlug={orgSlug}
              pipeline={pipeline}
            />
          ))}
        </div>
      )}
    </div>
  );
}
