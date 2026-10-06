import { CaptureMetricName } from "@/lib/enums/capture";
import { WorkingHabitKind, WorkingHabitStatKind } from "@/lib/enums/workbench";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { pluralize, pluralNoun } from "@/lib/helpers/common/pluralize";
import type { CaptureMetricValues } from "@/lib/types/capture-query";
import type { WorkingHabit, WorkingHabitStat } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A missing count is one no stream could see, so it is no stat at all rather than a zero.
function countStat(
  kind: WorkingHabitStatKind,
  count: number | null | undefined,
  noun: string,
): WorkingHabitStat | null {
  if (count === null || count === undefined) return null;
  return {
    kind,
    value: String(count),
    label: pluralNoun(count, noun),
    isZero: count === 0,
  };
}

// Zeros sink below the numbers that say something, but stay: "0 interrupts" is
// still a reading. Nulls are what the capture could not measure, so they are dropped.
function orderStats(stats: (WorkingHabitStat | null)[]): WorkingHabitStat[] {
  const measured = stats.filter(
    (stat): stat is WorkingHabitStat => stat !== null,
  );
  return [
    ...measured.filter((stat) => !stat.isZero),
    ...measured.filter((stat) => stat.isZero),
  ];
}

function describeSteering(metrics: CaptureMetricValues): string {
  const promptCount = metrics[CaptureMetricName.PromptCount];
  const medianPromptGapMs = metrics[CaptureMetricName.MedianPromptGapMs];
  if (promptCount === undefined) return "Couldn't see their prompts.";
  if (promptCount === null || promptCount === 0) return "No prompts sent.";
  const cadence =
    medianPromptGapMs === null || medianPromptGapMs === undefined
      ? ""
      : `, about ${formatDurationMs(medianPromptGapMs)} apart`;
  return `Directed the agent with ${pluralize(promptCount, "prompt")}${cadence}.`;
}

function describeChecking(metrics: CaptureMetricValues): string {
  const reviewAfterTurnRate = metrics[CaptureMetricName.ReviewAfterTurnRate];
  const terminalCommandCount = metrics[CaptureMetricName.TerminalCommandCount];
  if (reviewAfterTurnRate !== null && reviewAfterTurnRate !== undefined) {
    return `Reviewed the diff after ${Math.round(reviewAfterTurnRate * 100)}% of agent turns.`;
  }
  if (terminalCommandCount !== null && terminalCommandCount !== undefined) {
    return terminalCommandCount > 0
      ? `Ran ${pluralize(terminalCommandCount, "command")} in the terminal.`
      : "No checks of their own captured.";
  }
  return reviewAfterTurnRate === undefined
    ? "Couldn't see their checks."
    : "No checks of their own captured.";
}

function describeHandsOn(metrics: CaptureMetricValues): string {
  const manualLinesChanged = metrics[CaptureMetricName.ManualLinesChanged];
  if (manualLinesChanged === undefined) return "Couldn't see hand edits.";
  return manualLinesChanged === null || manualLinesChanged === 0
    ? "No hand edits captured."
    : `Edited ${pluralize(manualLinesChanged, "line")} by hand.`;
}

function describeDelegating(metrics: CaptureMetricValues): string {
  const promptCount = metrics[CaptureMetricName.PromptCount];
  const toolUseCount = metrics[CaptureMetricName.ToolUseCount];
  const failedTurnCount = metrics[CaptureMetricName.FailedTurnCount] ?? 0;
  if (promptCount === undefined || toolUseCount === undefined) {
    return "Couldn't see the agent's work.";
  }
  if (promptCount === null || promptCount === 0) {
    return "The agent never took a turn.";
  }
  const failed = failedTurnCount === 0 ? "" : `; ${failedTurnCount} failed`;
  return `Handed off ${pluralize(toolUseCount ?? 0, "tool call")} across ${pluralize(promptCount, "prompt")}${failed}.`;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** A record's rule metrics read as four working habits, each a sentence over its stats. */
export function buildWorkingHabits(
  metrics: CaptureMetricValues,
): WorkingHabit[] {
  const planModePromptCount = metrics[CaptureMetricName.PlanModePromptCount];
  const medianPromptGapMs = metrics[CaptureMetricName.MedianPromptGapMs];
  const reviewAfterTurnRate = metrics[CaptureMetricName.ReviewAfterTurnRate];
  const diffReviewMs = metrics[CaptureMetricName.DiffReviewMs];

  return [
    {
      kind: WorkingHabitKind.Steering,
      summary: describeSteering(metrics),
      stats: orderStats([
        countStat(
          WorkingHabitStatKind.Prompts,
          metrics[CaptureMetricName.PromptCount],
          "prompt",
        ),
        planModePromptCount === null || planModePromptCount === undefined
          ? null
          : {
              kind: WorkingHabitStatKind.PlanModePrompts,
              value: String(planModePromptCount),
              label: "in plan mode",
              isZero: planModePromptCount === 0,
            },
        medianPromptGapMs === null || medianPromptGapMs === undefined
          ? null
          : {
              kind: WorkingHabitStatKind.MedianPromptGap,
              value: formatDurationMs(medianPromptGapMs),
              label: "median gap",
              isZero: false,
            },
        countStat(
          WorkingHabitStatKind.Interrupts,
          metrics[CaptureMetricName.InterruptCount],
          "interrupt",
        ),
      ]),
    },
    {
      kind: WorkingHabitKind.Checking,
      summary: describeChecking(metrics),
      stats: orderStats([
        reviewAfterTurnRate === null || reviewAfterTurnRate === undefined
          ? null
          : {
              kind: WorkingHabitStatKind.DiffReviewRate,
              value: `${Math.round(reviewAfterTurnRate * 100)}%`,
              label: "of turns reviewed",
              isZero: Math.round(reviewAfterTurnRate * 100) === 0,
            },
        diffReviewMs === null || diffReviewMs === undefined
          ? null
          : {
              kind: WorkingHabitStatKind.DiffReviewTime,
              value: formatDurationMs(diffReviewMs),
              label: "reading diffs",
              isZero: diffReviewMs === 0,
            },
        countStat(
          WorkingHabitStatKind.TerminalCommands,
          metrics[CaptureMetricName.TerminalCommandCount],
          "terminal command",
        ),
      ]),
    },
    {
      kind: WorkingHabitKind.HandsOn,
      summary: describeHandsOn(metrics),
      stats: orderStats([
        countStat(
          WorkingHabitStatKind.HandEditedLines,
          metrics[CaptureMetricName.ManualLinesChanged],
          "hand-edited line",
        ),
        countStat(
          WorkingHabitStatKind.ManualSaves,
          metrics[CaptureMetricName.ManualSaveCount],
          "manual save",
        ),
      ]),
    },
    {
      kind: WorkingHabitKind.Delegating,
      summary: describeDelegating(metrics),
      stats: orderStats([
        countStat(
          WorkingHabitStatKind.ToolCalls,
          metrics[CaptureMetricName.ToolUseCount],
          "tool call",
        ),
        countStat(
          WorkingHabitStatKind.Subagents,
          metrics[CaptureMetricName.SubagentCount],
          "sub-agent",
        ),
        countStat(
          WorkingHabitStatKind.FailedTurns,
          metrics[CaptureMetricName.FailedTurnCount],
          "failed turn",
        ),
      ]),
    },
  ];
}
