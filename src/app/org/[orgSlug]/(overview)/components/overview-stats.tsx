import type { OverviewStats as OverviewStatsValues } from "@/lib/types/organizations";
import { ListBox } from "@/shared-components/list-box";
import { MetricTile } from "@/shared-components/metric-tile";
import { MetricTileGrid } from "@/shared-components/metric-tile-grid";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OverviewStatsProps = {
  stats: OverviewStatsValues;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The overview's strip of three headline numbers. */
export function OverviewStats({ stats }: OverviewStatsProps) {
  return (
    <ListBox>
      <MetricTileGrid columns={3}>
        <MetricTile
          label="Active candidates"
          value={String(stats.activeCandidateCount)}
          detail="with an active candidate"
        />
        <MetricTile
          label="Live assessments"
          value={String(stats.liveAssessmentCount)}
          detail="with the candidate"
        />
        <MetricTile
          label="Awaiting review"
          value={String(stats.awaitingReviewCount)}
          detail="submitted, not yet completed"
        />
      </MetricTileGrid>
    </ListBox>
  );
}
