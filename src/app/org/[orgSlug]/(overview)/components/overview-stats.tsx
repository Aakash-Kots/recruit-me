import { OVERVIEW_CALL_WINDOW_DAYS } from "@/lib/constants/organizations";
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

/** The overview's strip of four headline numbers. */
export function OverviewStats({ stats }: OverviewStatsProps) {
  return (
    <ListBox>
      <MetricTileGrid columns={4}>
        <MetricTile
          label="Active candidates"
          value={String(stats.activeCandidateCount)}
          detail="with an active lead"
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
        <MetricTile
          label="Upcoming calls"
          value={String(stats.upcomingCallCount)}
          detail={`in the next ${OVERVIEW_CALL_WINDOW_DAYS} days`}
        />
      </MetricTileGrid>
    </ListBox>
  );
}
