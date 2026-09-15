import type { AssessmentMetrics } from "@/lib/types/assessments";
import { ListBox } from "@/shared-components/list-box";
import { MetricTile } from "@/shared-components/metric-tile";
import { MetricTileGrid } from "@/shared-components/metric-tile-grid";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentMetricTilesProps = {
  metrics: AssessmentMetrics;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// An em dash, never a zero: a metric with a denominator or an extremum is null
// when there is nothing to compute it over, and rendering that as 0 would say
// the candidate did the work badly rather than that no work has landed.
/** Format a nullable metric, showing a dash where there is no answer. */
function toTileValue(value: number | null): string {
  return value === null ? "—" : String(value);
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Rendered by both the workspace page and the candidate's mirror, from one type
// built by one loader: that the two show the same numbers is structural rather
// than a promise anyone has to keep by hand.
/** The six headline numbers describing the shape of a candidate's work. */
export function AssessmentMetricTiles({ metrics }: AssessmentMetricTilesProps) {
  return (
    <ListBox>
      <MetricTileGrid columns={3}>
        <MetricTile
          label="Pull requests"
          value={String(metrics.pullRequestCount)}
          detail={`${metrics.mergedPullRequestCount} merged`}
        />
        <MetricTile
          label="Median PR size"
          value={toTileValue(metrics.medianPullRequestSize)}
          detail="lines changed"
        />
        <MetricTile
          label="Commits"
          value={String(metrics.commitCount)}
          detail={`+${metrics.totalAdditions} −${metrics.totalDeletions}`}
        />
        <MetricTile
          label="CI pass rate"
          value={
            metrics.ciPassRate === null
              ? "—"
              : `${Math.round(metrics.ciPassRate * 100)}%`
          }
          detail={`of ${metrics.ciRatedPullRequestCount} pull requests`}
        />
        <MetricTile
          label="Days to first PR"
          value={toTileValue(metrics.daysFromAcceptToFirstPullRequest)}
          detail="from accepting"
        />
        <MetricTile
          label="Days to submit"
          value={toTileValue(metrics.daysFromAcceptToSubmit)}
          detail="from accepting"
        />
      </MetricTileGrid>
    </ListBox>
  );
}
