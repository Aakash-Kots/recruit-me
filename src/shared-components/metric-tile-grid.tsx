import type { ReactNode } from "react";
import { cn } from "@/lib/helpers/common/cn";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MetricTileGridProps = {
  columns: 2 | 3 | 4;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const METRIC_TILE_GRID_COLUMN_CLASSES: Record<2 | 3 | 4, string> = {
  2: "grid-cols-2",
  3: "grid-cols-2 md:grid-cols-3",
  4: "grid-cols-2 md:grid-cols-3 lg:grid-cols-4",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Each MetricTile carries its own right/bottom border. Pulling the grid's own
// outer edge back by that same 1px hides the stray border past the last column
// and row, so the tiles' borders read as clean dividers at every breakpoint.
/** A responsive grid of MetricTile cells meant to sit inside a ListBox. */
export function MetricTileGrid({ columns, children }: MetricTileGridProps) {
  return (
    <div className="overflow-hidden">
      <div className={cn("-mr-px -mb-px grid", METRIC_TILE_GRID_COLUMN_CLASSES[columns])}>
        {children}
      </div>
    </div>
  );
}
