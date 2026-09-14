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
    <dl className="flex flex-col gap-2.5">
      {ASSESSMENT_PULL_REQUEST_SIZE_BUCKETS.map((band) => {
        const count = metrics.pullRequestSizeBuckets[band.bucket];
        return (
          <div key={band.bucket} className="flex items-center gap-3">
            <dt className="text-muted-foreground w-24 shrink-0 font-mono text-xs">
              {band.label}
            </dt>
            <div aria-hidden className="bg-muted h-2 flex-1 overflow-hidden rounded-sm">
              <div
                className="bg-primary h-full rounded-sm"
                style={{
                  width: `${(count / metrics.pullRequestCount) * 100}%`,
                }}
              />
            </div>
            <dd className="w-8 text-right font-mono text-xs tabular-nums">
              {count}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
