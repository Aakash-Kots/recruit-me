"use client";

import { Kanban, ListBullets } from "@phosphor-icons/react";
import {
  ROLE_LEAD_FILTER_KEYS,
  ROLE_LEADS_VIEW_LABELS,
} from "@/lib/constants/roles";
import { RoleLeadsView } from "@/lib/enums/roles";
import { ToggleGroup, ToggleGroupItem } from "@/shadcn-components/toggle-group";
import { FilterBar } from "@/shared-components/filter-bar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleFilterBarProps = {
  query: string;
  onQueryChange: (query: string) => void;
  view: RoleLeadsView;
  onViewChange: (view: RoleLeadsView) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The role's qualifier filter box with its List/Board view toggle. */
export function RoleFilterBar({
  query,
  onQueryChange,
  view,
  onViewChange,
}: RoleFilterBarProps) {
  return (
    <FilterBar
      query={query}
      onQueryChange={onQueryChange}
      placeholder="Filter leads, e.g. stage=take-home lang=go"
      qualifierKeys={ROLE_LEAD_FILTER_KEYS}
      trailing={
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={view}
          onValueChange={(value) => {
            const nextView = Object.values(RoleLeadsView).find((entry) => entry === value);
            if (nextView !== undefined) onViewChange(nextView);
          }}
          aria-label="Leads view"
        >
          <ToggleGroupItem value={RoleLeadsView.List} className="cursor-pointer">
            <ListBullets aria-hidden />
            {ROLE_LEADS_VIEW_LABELS[RoleLeadsView.List]}
          </ToggleGroupItem>
          <ToggleGroupItem value={RoleLeadsView.Board} className="cursor-pointer">
            <Kanban aria-hidden />
            {ROLE_LEADS_VIEW_LABELS[RoleLeadsView.Board]}
          </ToggleGroupItem>
        </ToggleGroup>
      }
    />
  );
}
