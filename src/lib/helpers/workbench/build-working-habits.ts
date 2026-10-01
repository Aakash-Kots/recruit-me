import { WorkingHabitKind, WorkingHabitStatKind } from "@/lib/enums/workbench";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { pluralize, pluralNoun } from "@/lib/helpers/common/pluralize";
import type {
  WorkbenchMetricsView,
  WorkingHabit,
  WorkingHabitStat,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function countStat(
  kind: WorkingHabitStatKind,
  count: number,
  noun: string,
): WorkingHabitStat {
  return {
    kind,
    value: String(count),
    label: pluralNoun(count, noun),
    isZero: count === 0,
  };
}

// Zeros sink below the numbers that say something, but stay: "0 interrupts" is
// still a reading. Nulls are what a surface cannot measure, so they are dropped.
function orderStats(stats: (WorkingHabitStat | null)[]): WorkingHabitStat[] {
  const measured = stats.filter(
    (stat): stat is WorkingHabitStat => stat !== null,
  );
  return [
    ...measured.filter((stat) => !stat.isZero),
    ...measured.filter((stat) => stat.isZero),
  ];
}

function describeChecking(metrics: WorkbenchMetricsView): string {
  if (metrics.reviewAfterTurnRate !== null) {
    return `Reviewed the diff after ${Math.round(metrics.reviewAfterTurnRate * 100)}% of agent turns.`;
  }
  return metrics.terminalCommandCount > 0
    ? `Ran ${pluralize(metrics.terminalCommandCount, "command")} in the terminal.`
    : "No checks of their own captured.";
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The activity metrics read as four working habits, each a sentence over its stats. */
export function buildWorkingHabits(
  metrics: WorkbenchMetricsView,
): WorkingHabit[] {
  const {
    promptCount,
    planModePromptCount,
    medianPromptGapMs,
    interruptCount,
    reviewAfterTurnRate,
    diffReviewMs,
    terminalCommandCount,
    manualLinesChanged,
    manualSaveCount,
    worktreeCount,
    agentTurnCount,
    toolUseCount,
    subagentCount,
    failedTurnCount,
  } = metrics;
  const reviewPercent =
    reviewAfterTurnRate === null ? null : Math.round(reviewAfterTurnRate * 100);

  return [
    {
      kind: WorkingHabitKind.Steering,
      summary:
        promptCount === 0
          ? "No prompts sent yet."
          : `Directed the agent with ${pluralize(promptCount, "prompt")}${medianPromptGapMs === null ? "" : `, about ${formatDurationMs(medianPromptGapMs)} apart`}.`,
      stats: orderStats([
        countStat(WorkingHabitStatKind.Prompts, promptCount, "prompt"),
        planModePromptCount === null
          ? null
          : {
              kind: WorkingHabitStatKind.PlanModePrompts,
              value: String(planModePromptCount),
              label: "in plan mode",
              isZero: planModePromptCount === 0,
            },
        medianPromptGapMs === null
          ? null
          : {
              kind: WorkingHabitStatKind.MedianPromptGap,
              value: formatDurationMs(medianPromptGapMs),
              label: "median gap",
              isZero: false,
            },
        countStat(WorkingHabitStatKind.Interrupts, interruptCount, "interrupt"),
      ]),
    },
    {
      kind: WorkingHabitKind.Checking,
      summary: describeChecking(metrics),
      stats: orderStats([
        reviewPercent === null
          ? null
          : {
              kind: WorkingHabitStatKind.DiffReviewRate,
              value: `${reviewPercent}%`,
              label: "of turns reviewed",
              isZero: reviewPercent === 0,
            },
        diffReviewMs === null
          ? null
          : {
              kind: WorkingHabitStatKind.DiffReviewTime,
              value: formatDurationMs(diffReviewMs),
              label: "reading diffs",
              isZero: diffReviewMs === 0,
            },
        countStat(
          WorkingHabitStatKind.TerminalCommands,
          terminalCommandCount,
          "terminal command",
        ),
      ]),
    },
    {
      kind: WorkingHabitKind.HandsOn,
      summary:
        manualLinesChanged === 0
          ? "No hand edits captured."
          : `Edited ${pluralize(manualLinesChanged, "line")} by hand.`,
      stats: orderStats([
        countStat(
          WorkingHabitStatKind.HandEditedLines,
          manualLinesChanged,
          "hand-edited line",
        ),
        countStat(
          WorkingHabitStatKind.ManualSaves,
          manualSaveCount,
          "manual save",
        ),
        countStat(WorkingHabitStatKind.Worktrees, worktreeCount, "worktree"),
      ]),
    },
    {
      kind: WorkingHabitKind.Delegating,
      summary:
        agentTurnCount === 0
          ? "The agent has not taken a turn yet."
          : `Handed off ${pluralize(toolUseCount, "tool call")} across ${pluralize(agentTurnCount, "agent turn")}${failedTurnCount === 0 ? "" : `; ${failedTurnCount} failed`}.`,
      stats: orderStats([
        countStat(
          WorkingHabitStatKind.AgentTurns,
          agentTurnCount,
          "agent turn",
        ),
        countStat(WorkingHabitStatKind.ToolCalls, toolUseCount, "tool call"),
        subagentCount === null
          ? null
          : countStat(
              WorkingHabitStatKind.Subagents,
              subagentCount,
              "sub-agent",
            ),
        countStat(
          WorkingHabitStatKind.FailedTurns,
          failedTurnCount,
          "failed turn",
        ),
      ]),
    },
  ];
}
