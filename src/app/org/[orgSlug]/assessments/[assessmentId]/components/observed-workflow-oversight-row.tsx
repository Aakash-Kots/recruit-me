import {
  RECORDING_OBSERVATION_MIN_DECISIONS,
  RECORDING_OBSERVATION_RUBBER_STAMP_MS,
} from "@/lib/constants/recording-observations";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { formatPercent } from "@/lib/helpers/common/format-percent";
import type { ObservedWorkflowMetrics } from "@/lib/types/recording-observations";
import { ListBox } from "@/shared-components/list-box";
import { MetricTile } from "@/shared-components/metric-tile";
import { MetricTileGrid } from "@/shared-components/metric-tile-grid";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ObservedWorkflowOversightRowProps = {
  metrics: ObservedWorkflowMetrics;
};

type OversightTile = {
  label: string;
  value: string;
  detail: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MISSING_VALUE = "—";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A rate with too few decisions under it reads "—" with the reason beneath,
// never 0%, so a quiet recording is never mistaken for careless oversight.
/** How the candidate oversaw their agent, as four numbers computed from the footage. */
export function ObservedWorkflowOversightRow({ metrics }: ObservedWorkflowOversightRowProps) {
  const tiles: OversightTile[] = [
    metrics.rubberStampRate === null
      ? {
          label: "Rubber-stamp rate",
          value: MISSING_VALUE,
          detail: `Fewer than ${RECORDING_OBSERVATION_MIN_DECISIONS} approvals observed`,
        }
      : {
          label: "Rubber-stamp rate",
          value: formatPercent(metrics.rubberStampRate),
          detail: `Approved within ${formatDurationMs(RECORDING_OBSERVATION_RUBBER_STAMP_MS)}, nothing read`,
        },
    metrics.medianApprovalLatencyMs === null
      ? { label: "Median approval", value: MISSING_VALUE, detail: "No approvals observed" }
      : {
          label: "Median approval",
          value: formatDurationMs(metrics.medianApprovalLatencyMs),
          detail: "From prompt to answer",
        },
    metrics.postTurnReviewRate === null
      ? { label: "Turns reviewed", value: MISSING_VALUE, detail: "No agent turns observed" }
      : {
          label: "Turns reviewed",
          value: formatPercent(metrics.postTurnReviewRate),
          detail: "Agent edits read before moving on",
        },
    metrics.verifiedAfterEditRate === null
      ? { label: "Verified after edits", value: MISSING_VALUE, detail: "No agent turns observed" }
      : {
          label: "Verified after edits",
          value: formatPercent(metrics.verifiedAfterEditRate),
          detail: "Turns followed by a test or a run",
        },
  ];

  return (
    <ListBox>
      <MetricTileGrid columns={4}>
        {tiles.map((tile) => (
          <MetricTile key={tile.label} label={tile.label} value={tile.value} detail={tile.detail} />
        ))}
      </MetricTileGrid>
    </ListBox>
  );
}
