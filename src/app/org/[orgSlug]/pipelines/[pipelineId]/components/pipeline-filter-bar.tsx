"use client";

import { Kanban, ListBullets } from "@phosphor-icons/react";
import { PIPELINE_LEADS_VIEW_LABELS } from "@/lib/constants/pipelines";
import { PipelineLeadFilterKey, PipelineLeadsView } from "@/lib/enums/pipelines";
import { ToggleGroup, ToggleGroupItem } from "@/shadcn-components/toggle-group";
import { FilterBar } from "@/shared-components/filter-bar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PipelineFilterBarProps = {
  query: string;
  onQueryChange: (query: string) => void;
  view: PipelineLeadsView;
  onViewChange: (view: PipelineLeadsView) => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PIPELINE_LEAD_FILTER_KEYS = Object.values(PipelineLeadFilterKey);

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The pipeline's qualifier filter box with its List/Board view toggle. */
export function PipelineFilterBar({
  query,
  onQueryChange,
  view,
  onViewChange,
}: PipelineFilterBarProps) {
  return (
    <FilterBar
      query={query}
      onQueryChange={onQueryChange}
      placeholder="Filter leads, e.g. stage=take-home lang=go"
      qualifierKeys={PIPELINE_LEAD_FILTER_KEYS}
      trailing={
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={view}
          onValueChange={(value) => {
            const nextView = Object.values(PipelineLeadsView).find((entry) => entry === value);
            if (nextView !== undefined) onViewChange(nextView);
          }}
          aria-label="Leads view"
        >
          <ToggleGroupItem value={PipelineLeadsView.List} className="cursor-pointer">
            <ListBullets aria-hidden />
            {PIPELINE_LEADS_VIEW_LABELS[PipelineLeadsView.List]}
          </ToggleGroupItem>
          <ToggleGroupItem value={PipelineLeadsView.Board} className="cursor-pointer">
            <Kanban aria-hidden />
            {PIPELINE_LEADS_VIEW_LABELS[PipelineLeadsView.Board]}
          </ToggleGroupItem>
        </ToggleGroup>
      }
    />
  );
}
