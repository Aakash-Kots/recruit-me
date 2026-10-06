import { CaptureMetricName } from "@/lib/enums/capture";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import type { SubagentTypeCounts } from "@/lib/schemas";
import type {
  CaptureMetricValues,
  CaptureNumericMetricName,
} from "@/lib/types/capture-query";
import { ListBox } from "@/shared-components/list-box";
import { MetricTile } from "@/shared-components/metric-tile";
import { MetricTileGrid } from "@/shared-components/metric-tile-grid";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkingWithAiMetricsPanelProps = {
  metrics: CaptureMetricValues;
};

type MetricValueFormat = (value: number) => string;

type CapturedTileProps = {
  label: string;
  metrics: CaptureMetricValues;
  name: CaptureNumericMetricName;
  format?: MetricValueFormat;
  /** The quiet line under the value, shown whenever the capture could see the metric. */
  detail: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SUBAGENT_TYPE_HINT_LIMIT = 2;

const NO_ANSWER = "—";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Format a nullable count as a plain number, dashed where there is no answer. */
function toCountText(value: number | null | undefined): string {
  return value === null || value === undefined ? NO_ANSWER : String(value);
}

/** Format a nullable millisecond duration, dashed when there is nothing to time. */
function toDurationText(ms: number | null | undefined): string {
  return ms === null || ms === undefined ? NO_ANSWER : formatDurationMs(ms);
}

/** Format a [0, 1] rate as a whole percentage. */
function toRateText(rate: number): string {
  return `${Math.round(rate * 100)}%`;
}

/** The most-started sub-agent types, as a short "3 Explore · 1 Plan" hint. */
function toSubagentTypeHint(
  counts: SubagentTypeCounts | null | undefined,
): string {
  if (counts === null || counts === undefined) return "started by the agent";
  const entries = Object.entries(counts);
  if (entries.length === 0) return "none started";
  return entries
    .toSorted(([, left], [, right]) => right - left)
    .slice(0, SUBAGENT_TYPE_HINT_LIMIT)
    .map(([agentType, count]) => `${count} ${agentType}`)
    .join(" · ");
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// A metric with no row is one the capture couldn't see, which is said outright;
// a null value had an empty denominator, so it dashes like the code-shape tiles.
function CapturedTile({
  label,
  metrics,
  name,
  format = String,
  detail,
}: CapturedTileProps) {
  const value = metrics[name];
  if (value === undefined) {
    return <MetricTile label={label} value={NO_ANSWER} detail="couldn't see" />;
  }
  return (
    <MetricTile
      label={label}
      value={value === null ? NO_ANSWER : format(value)}
      detail={detail}
    />
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Rendered by both the workspace page and the candidate's after-submission mirror
// from one metric map, so the two sides show identical numbers by construction.
/** The behavioral signals frozen in the attempt's session record. */
export function WorkingWithAiMetricsPanel({
  metrics,
}: WorkingWithAiMetricsPanelProps) {
  return (
    <div className="flex flex-col gap-3">
      <ListBox>
        <MetricTileGrid columns={3}>
          <CapturedTile
            label="Active time"
            metrics={metrics}
            name={CaptureMetricName.ActiveMs}
            format={formatDurationMs}
            detail={`${toDurationText(metrics[CaptureMetricName.IdleMs])} idle`}
          />
          <CapturedTile
            label="Prompts"
            metrics={metrics}
            name={CaptureMetricName.PromptCount}
            detail={`${toCountText(metrics[CaptureMetricName.MedianPromptChars])} median chars`}
          />
          <CapturedTile
            label="Median prompt gap"
            metrics={metrics}
            name={CaptureMetricName.MedianPromptGapMs}
            format={formatDurationMs}
            detail="between prompts"
          />
          <CapturedTile
            label="Interrupts"
            metrics={metrics}
            name={CaptureMetricName.InterruptCount}
            detail={`${toCountText(metrics[CaptureMetricName.FailedTurnCount])} failed`}
          />
          <CapturedTile
            label="Tool uses"
            metrics={metrics}
            name={CaptureMetricName.ToolUseCount}
            detail="by the agent"
          />
          <CapturedTile
            label="Diff review time"
            metrics={metrics}
            name={CaptureMetricName.DiffReviewMs}
            format={formatDurationMs}
            detail={`${toCountText(metrics[CaptureMetricName.DiffReviewCount])} reviews`}
          />
          <CapturedTile
            label="Review after turn"
            metrics={metrics}
            name={CaptureMetricName.ReviewAfterTurnRate}
            format={toRateText}
            detail="of agent turns"
          />
          <CapturedTile
            label="Manual edits"
            metrics={metrics}
            name={CaptureMetricName.ManualLinesChanged}
            detail={`${toCountText(metrics[CaptureMetricName.ManualSaveCount])} saves`}
          />
          <CapturedTile
            label="Terminal commands"
            metrics={metrics}
            name={CaptureMetricName.TerminalCommandCount}
            detail="run by hand"
          />
          <CapturedTile
            label="Agent lines kept"
            metrics={metrics}
            name={CaptureMetricName.AgentLinesKept}
            detail={`${toCountText(metrics[CaptureMetricName.AgentLinesRewritten])} rewritten · ${toCountText(metrics[CaptureMetricName.AgentLinesReverted])} reverted`}
          />
          <CapturedTile
            label="Sessions"
            metrics={metrics}
            name={CaptureMetricName.SessionCount}
            detail="agent conversations"
          />
          <CapturedTile
            label="Sub-agents"
            metrics={metrics}
            name={CaptureMetricName.SubagentCount}
            detail={toSubagentTypeHint(
              metrics[CaptureMetricName.SubagentTypeCounts],
            )}
          />
          <CapturedTile
            label="Sub-agent tool uses"
            metrics={metrics}
            name={CaptureMetricName.SubagentToolCallCount}
            detail="by sub-agents"
          />
          <CapturedTile
            label="Permission prompts"
            metrics={metrics}
            name={CaptureMetricName.PermissionPromptCount}
            detail="asked of the candidate"
          />
          <CapturedTile
            label="Compactions"
            metrics={metrics}
            name={CaptureMetricName.CompactionCount}
            detail="context summarized"
          />
          <CapturedTile
            label="Plan-mode prompts"
            metrics={metrics}
            name={CaptureMetricName.PlanModePromptCount}
            detail="sent in plan mode"
          />
          <CapturedTile
            label="Rejected edits"
            metrics={metrics}
            name={CaptureMetricName.RejectedEditCount}
            detail="agent edits turned down"
          />
          <CapturedTile
            label="Modified edits"
            metrics={metrics}
            name={CaptureMetricName.ModifiedEditCount}
            detail="changed before accepting"
          />
        </MetricTileGrid>
      </ListBox>
      <p className="text-muted-foreground text-xs">
        Agent signals — advisory. Observed behavior, not a score; you decide.
      </p>
    </div>
  );
}
