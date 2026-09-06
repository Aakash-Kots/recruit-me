import { ASSESSMENT_PULL_REQUEST_SIZE_BUCKETS } from "@/lib/constants/assessments";
import type { AssessmentMetrics } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentSizeDistributionProps = {
  metrics: AssessmentMetrics;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Bars rather than a chart library: four fixed bands whose widths are a share of
// one count, which is a div and a percentage.
/** How a candidate's pull requests fall across the four line-count bands. */
export function AssessmentSizeDistribution({
  metrics,
}: AssessmentSizeDistributionProps) {
  if (metrics.pullRequestCount === 0) {
    return (
      <p className="text-muted-foreground text-sm">No pull requests yet</p>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {ASSESSMENT_PULL_REQUEST_SIZE_BUCKETS.map((band) => {
        const count = metrics.pullRequestSizeBuckets[band.bucket];
        return (
          <div key={band.bucket} className="flex items-center gap-3">
            <span className="text-muted-foreground w-20 text-xs">
              {band.label}
            </span>
            <div className="bg-muted h-2 flex-1 rounded-full">
              <div
                className="bg-primary h-2 rounded-full"
                style={{
                  width: `${(count / metrics.pullRequestCount) * 100}%`,
                }}
              />
            </div>
            <span className="w-6 text-right font-mono text-xs">{count}</span>
          </div>
        );
      })}
    </div>
  );
}
