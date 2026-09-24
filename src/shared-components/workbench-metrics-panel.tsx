import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import type { SubagentTypeCounts } from "@/lib/schemas";
import type { WorkbenchMetricsView } from "@/lib/types/workbench";
import { ListBox } from "@/shared-components/list-box";
import { MetricTile } from "@/shared-components/metric-tile";
import { MetricTileGrid } from "@/shared-components/metric-tile-grid";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkbenchMetricsPanelProps = {
  metrics: WorkbenchMetricsView;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SUBAGENT_TYPE_HINT_LIMIT = 2;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The same dash-not-zero rule the code-shape tiles follow: a null metric has no
// denominator to compute over, and a zero would read as "did it badly".
/** Format a nullable count, showing a dash where there is no answer. */
function toTileValue(value: number | null): string {
  return value === null ? "—" : String(value);
}

/** Format a nullable millisecond duration, dashed when there is nothing to time. */
function toDurationValue(ms: number | null): string {
  return ms === null ? "—" : formatDurationMs(ms);
}

/** The most-started sub-agent types, as a short "3 Explore · 1 Plan" hint. */
function toSubagentTypeHint(counts: SubagentTypeCounts | null): string {
  if (counts === null) return "started by the agent";
  const entries = Object.entries(counts);
  if (entries.length === 0) return "none started";
  return entries
    .toSorted(([, left], [, right]) => right - left)
    .slice(0, SUBAGENT_TYPE_HINT_LIMIT)
    .map(([agentType, count]) => `${count} ${agentType}`)
    .join(" · ");
}

/** Format a nullable [0, 1] rate as a whole percentage, dashed when undefined. */
function toRateValue(rate: number | null): string {
  return rate === null ? "—" : `${Math.round(rate * 100)}%`;
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Rendered by both the workspace page and the candidate's after-submission mirror
// from one view type, so the two sides show identical numbers by construction.
/** The behavioral signals captured while a candidate worked in the workbench. */
export function WorkbenchMetricsPanel({ metrics }: WorkbenchMetricsPanelProps) {
  return (
    <div className="flex flex-col gap-3">
      <ListBox>
        <MetricTileGrid columns={3}>
          <MetricTile
            label="Active time"
            value={toDurationValue(metrics.activeMs)}
            detail={`${toDurationValue(metrics.idleMs)} idle`}
          />
          <MetricTile
            label="Prompts"
            value={String(metrics.promptCount)}
            detail={`${toTileValue(metrics.medianPromptChars)} median chars`}
          />
          <MetricTile
            label="Median prompt gap"
            value={toDurationValue(metrics.medianPromptGapMs)}
            detail="between prompts"
          />
          <MetricTile
            label="Prompt quality"
            value={toTileValue(metrics.promptQualityMean)}
            detail="advisory · mean of scored prompts"
          />
          <MetricTile
            label="Agent turns"
            value={String(metrics.agentTurnCount)}
            detail={`${metrics.interruptCount} interrupted · ${metrics.failedTurnCount} failed`}
          />
          <MetricTile
            label="Tool uses"
            value={String(metrics.toolUseCount)}
            detail="by the agent"
          />
          <MetricTile
            label="Diff review time"
            value={toDurationValue(metrics.diffReviewMs)}
            detail={`${toTileValue(metrics.diffReviewCount)} reviews`}
          />
          <MetricTile
            label="Review after turn"
            value={toRateValue(metrics.reviewAfterTurnRate)}
            detail="of agent turns"
          />
          <MetricTile
            label="Manual edits"
            value={String(metrics.manualLinesChanged)}
            detail={`${metrics.manualSaveCount} saves`}
          />
          <MetricTile
            label="Terminal commands"
            value={String(metrics.terminalCommandCount)}
            detail="run by hand"
          />
          <MetricTile
            label="Worktrees"
            value={String(metrics.worktreeCount)}
            detail="branches opened"
          />
          <MetricTile
            label="Sessions"
            value={String(metrics.sessionCount)}
            detail="agent conversations"
          />
          <MetricTile
            label="Sub-agents"
            value={toTileValue(metrics.subagentCount)}
            detail={toSubagentTypeHint(metrics.subagentTypeCounts)}
          />
          <MetricTile
            label="Sub-agent tool uses"
            value={toTileValue(metrics.subagentToolCallCount)}
            detail="by sub-agents"
          />
          <MetricTile
            label="Permission prompts"
            value={toTileValue(metrics.permissionPromptCount)}
            detail="asked of the candidate"
          />
          <MetricTile
            label="Compactions"
            value={toTileValue(metrics.compactionCount)}
            detail="context summarized"
          />
          <MetricTile
            label="Plan-mode prompts"
            value={toTileValue(metrics.planModePromptCount)}
            detail="sent in plan mode"
          />
          <MetricTile
            label="Rejected edits"
            value={toTileValue(metrics.rejectedEditCount)}
            detail="agent edits turned down"
          />
          <MetricTile
            label="Modified edits"
            value={toTileValue(metrics.modifiedEditCount)}
            detail="changed before accepting"
          />
        </MetricTileGrid>
      </ListBox>
      <p className="text-muted-foreground text-xs">
        Workbench signals — advisory. Observed behavior, not a score; the human
        review decides.
      </p>
    </div>
  );
}
