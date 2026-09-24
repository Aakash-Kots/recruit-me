import { describe, expect, test } from "vitest";
import { WorkingHabitKind, WorkingHabitStatKind } from "@/lib/enums/workbench";
import { buildWorkingHabits } from "@/lib/helpers/workbench/build-working-habits";
import type { WorkbenchMetricsView } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// What an own-harness run with no editor capture looks like: counts, and nulls
// wherever the surface cannot measure.
const NULL_HEAVY_METRICS: WorkbenchMetricsView = {
  activeMs: null,
  idleMs: null,
  promptCount: 0,
  medianPromptGapMs: null,
  medianPromptChars: null,
  promptQualityMean: null,
  agentTurnCount: 0,
  interruptCount: 0,
  failedTurnCount: 0,
  toolUseCount: 0,
  diffReviewMs: null,
  diffReviewCount: null,
  reviewAfterTurnRate: null,
  manualSaveCount: 0,
  manualLinesChanged: 0,
  terminalCommandCount: 0,
  worktreeCount: 0,
  sessionCount: 0,
  subagentCount: null,
  subagentToolCallCount: null,
  subagentTypeCounts: null,
  permissionPromptCount: null,
  compactionCount: null,
  planModePromptCount: null,
  rejectedEditCount: null,
  modifiedEditCount: null,
  firstActivityAt: null,
  lastActivityAt: null,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildWorkingHabits", () => {
  test("drops the metrics a surface could not measure and keeps zero counts", () => {
    const habits = buildWorkingHabits(NULL_HEAVY_METRICS);
    expect(
      habits.map((habit) => ({
        kind: habit.kind,
        summary: habit.summary,
        stats: habit.stats.map((stat) => stat.kind),
      })),
    ).toEqual([
      {
        kind: WorkingHabitKind.Steering,
        summary: "No prompts sent yet.",
        stats: [WorkingHabitStatKind.Prompts, WorkingHabitStatKind.Interrupts],
      },
      {
        kind: WorkingHabitKind.Checking,
        summary: "No checks of their own captured.",
        stats: [WorkingHabitStatKind.TerminalCommands],
      },
      {
        kind: WorkingHabitKind.HandsOn,
        summary: "No hand edits captured.",
        stats: [
          WorkingHabitStatKind.HandEditedLines,
          WorkingHabitStatKind.ManualSaves,
          WorkingHabitStatKind.Worktrees,
        ],
      },
      {
        kind: WorkingHabitKind.Delegating,
        summary: "The agent has not taken a turn yet.",
        stats: [
          WorkingHabitStatKind.AgentTurns,
          WorkingHabitStatKind.ToolCalls,
          WorkingHabitStatKind.FailedTurns,
        ],
      },
    ]);
    expect(
      habits.flatMap((habit) => habit.stats).every((stat) => stat.isZero),
    ).toBe(true);
  });

  test("reads every measured metric into its habit, zeros last", () => {
    const habits = buildWorkingHabits({
      ...NULL_HEAVY_METRICS,
      promptCount: 24,
      planModePromptCount: 3,
      medianPromptGapMs: 4 * 60 * 1000,
      reviewAfterTurnRate: 0.684,
      diffReviewMs: 12 * 60 * 1000,
      subagentCount: 1,
    });
    expect(habits[0]?.summary).toBe(
      "Directed the agent with 24 prompts, about 4m 00s apart.",
    );
    expect(habits[0]?.stats).toEqual([
      {
        kind: WorkingHabitStatKind.Prompts,
        value: "24",
        label: "prompts",
        isZero: false,
      },
      {
        kind: WorkingHabitStatKind.PlanModePrompts,
        value: "3",
        label: "in plan mode",
        isZero: false,
      },
      {
        kind: WorkingHabitStatKind.MedianPromptGap,
        value: "4m 00s",
        label: "median gap",
        isZero: false,
      },
      {
        kind: WorkingHabitStatKind.Interrupts,
        value: "0",
        label: "interrupts",
        isZero: true,
      },
    ]);
    expect(habits[1]?.summary).toBe(
      "Reviewed the diff after 68% of agent turns.",
    );
    expect(habits[1]?.stats.map((stat) => stat.value)).toEqual([
      "68%",
      "12m 00s",
      "0",
    ]);
    expect(habits[3]?.stats[0]).toEqual({
      kind: WorkingHabitStatKind.Subagents,
      value: "1",
      label: "sub-agent",
      isZero: false,
    });
  });

  test("names failed turns in the delegating summary", () => {
    const habits = buildWorkingHabits({
      ...NULL_HEAVY_METRICS,
      agentTurnCount: 5,
      toolUseCount: 12,
      failedTurnCount: 2,
    });
    expect(habits[3]?.summary).toBe(
      "Handed off 12 tool calls across 5 agent turns; 2 failed.",
    );
  });
});
