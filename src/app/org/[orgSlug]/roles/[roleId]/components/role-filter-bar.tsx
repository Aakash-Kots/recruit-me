"use client";

import { type Icon, Kanban, ListBullets } from "@phosphor-icons/react";
import {
  ROLE_LEAD_FILTER_KEYS,
  ROLE_LEADS_VIEW_LABELS,
} from "@/lib/constants/roles";
import { RoleLeadsView } from "@/lib/enums/roles";
import { SegmentedControlSelection } from "@/lib/enums/segmented-control";
import { FilterBar } from "@/shared-components/filter-bar";
import { SegmentedControl } from "@/shared-components/segmented-control";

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
/* Constants */
// /////////////////////////////////////////////

const ROLE_LEADS_VIEW_ICONS: Record<RoleLeadsView, Icon> = {
  [RoleLeadsView.List]: ListBullets,
  [RoleLeadsView.Board]: Kanban,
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
        <SegmentedControl
          selection={SegmentedControlSelection.Single}
          ariaLabel="Leads view"
          value={view}
          onValueChange={onViewChange}
          options={Object.values(RoleLeadsView).map((entry) => ({
            value: entry,
            label: ROLE_LEADS_VIEW_LABELS[entry],
            icon: ROLE_LEADS_VIEW_ICONS[entry],
          }))}
        />
      }
    />
  );
}
