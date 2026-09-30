import { Skeleton } from "@/shadcn-components/skeleton";
import { ListBox } from "@/shared-components/list-box";
import { MetricTileGrid } from "@/shared-components/metric-tile-grid";
import { PageHeader } from "@/shared-components/page-header";
import { SkeletonRows } from "@/shared-components/skeleton-rows";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STAT_TILE_COUNT = 4;

const TAB_COUNT = 3;

const LIST_ROW_COUNT = 3;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function StatTilesSkeleton() {
  return (
    <ListBox>
      <MetricTileGrid columns={4}>
        {Array.from({ length: STAT_TILE_COUNT }, (_, tile) => (
          <div
            key={tile}
            className="border-border flex flex-col gap-2 border-r border-b px-3.5 py-3"
          >
            <Skeleton
              aria-hidden
              className="h-3 w-16 rounded-sm motion-reduce:animate-none"
            />
            <Skeleton
              aria-hidden
              className="h-6 w-10 rounded-sm motion-reduce:animate-none"
            />
          </div>
        ))}
      </MetricTileGrid>
    </ListBox>
  );
}

function TabStripSkeleton() {
  return (
    <div className="border-border flex gap-4 border-b px-3 pb-3">
      {Array.from({ length: TAB_COUNT }, (_, tab) => (
        <Skeleton
          key={tab}
          aria-hidden
          className="h-4 w-20 rounded-sm motion-reduce:animate-none"
        />
      ))}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Shaped like the connected view, the one a returning candidate lands on; a
// first visit swaps it for the onboarding card.
/** Placeholder shaped like the agentic profile page: header, headline numbers, tabs and rows. */
export default function AgenticProfileLoading() {
  return (
    <div aria-busy="true" className="flex w-full flex-col gap-6">
      <span className="sr-only">Loading</span>
      <PageHeader
        title="Agentic profile"
        meta="Private to you while we're only collecting"
        divider={false}
      />
      <StatTilesSkeleton />
      <div className="flex flex-col gap-4">
        <TabStripSkeleton />
        <SkeletonRows
          rowCount={LIST_ROW_COUNT}
          hasAvatar={false}
          hasTrailingLabel
          hasHeader={false}
        />
      </div>
    </div>
  );
}
