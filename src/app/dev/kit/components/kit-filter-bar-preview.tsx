"use client";

import { useState } from "react";
import { SegmentedControlSelection } from "@/lib/enums/segmented-control";
import { parseFilterQuery } from "@/lib/helpers/common/parse-filter-query";
import type { SegmentedControlOption } from "@/lib/types/segmented-control";
import { FilterBar } from "@/shared-components/filter-bar";
import { SegmentedControl } from "@/shared-components/segmented-control";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** Qualifier keys the kit's FilterBar demo understands. */
enum KitFilterKey {
  Status = "status",
  Lang = "lang",
}

/** The two views the kit's view toggle demo switches between. */
enum KitRoleCandidatesView {
  List = "list",
  Grid = "grid",
}

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const KIT_FILTER_BAR_INITIAL_QUERY = "status=hired,rejected lang=go queue";
const KIT_FILTER_QUALIFIER_KEYS = Object.values(KitFilterKey);

const KIT_ROLE_CANDIDATES_VIEW_OPTIONS: readonly SegmentedControlOption<KitRoleCandidatesView>[] = [
  { value: KitRoleCandidatesView.List, label: "List" },
  { value: KitRoleCandidatesView.Grid, label: "Grid" },
];

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** FilterBar wired to parseFilterQuery, with a live readout and a List/Grid toggle. */
export function KitFilterBarSection() {
  const [query, setQuery] = useState(KIT_FILTER_BAR_INITIAL_QUERY);
  const [view, setView] = useState<KitRoleCandidatesView>(KitRoleCandidatesView.List);

  const parsed = parseFilterQuery({ query, qualifierKeys: KIT_FILTER_QUALIFIER_KEYS });

  return (
    <div className="flex flex-col gap-3">
      <FilterBar
        query={query}
        onQueryChange={setQuery}
        placeholder="Filter candidates"
        qualifierKeys={KIT_FILTER_QUALIFIER_KEYS}
        trailing={
          <SegmentedControl
            selection={SegmentedControlSelection.Single}
            ariaLabel="Candidates view"
            value={view}
            onValueChange={setView}
            options={KIT_ROLE_CANDIDATES_VIEW_OPTIONS}
          />
        }
      />
      <dl className="flex flex-col gap-1 rounded-md border border-border bg-muted/50 p-3 font-mono text-xs">
        {KIT_FILTER_QUALIFIER_KEYS.map((key) => {
          const values = parsed.qualifiers[key];
          if (values === undefined) return null;
          return (
            <div key={key} className="flex gap-2">
              <dt className="text-muted-foreground">{key}=</dt>
              <dd>{`[${values.join(", ")}]`}</dd>
            </div>
          );
        })}
        <div className="flex gap-2">
          <dt className="text-muted-foreground">text=</dt>
          <dd>{parsed.text === "" ? "—" : parsed.text}</dd>
        </div>
      </dl>
    </div>
  );
}
