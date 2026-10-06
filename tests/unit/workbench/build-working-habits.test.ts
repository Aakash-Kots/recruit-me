import { describe, expect, test } from "vitest";
import { CaptureMetricName } from "@/lib/enums/capture";
import { WorkingHabitKind, WorkingHabitStatKind } from "@/lib/enums/workbench";
import { buildWorkingHabits } from "@/lib/helpers/workbench/build-working-habits";
import type { CaptureMetricValues } from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// What a hooks-only Claude Code record looks like: zero counts, nulls where a
// rate had no denominator, and no row at all for what the editor would have seen.
const HOOKS_ONLY_METRICS: CaptureMetricValues = {
  [CaptureMetricName.PromptCount]: 0,
  [CaptureMetricName.MedianPromptGapMs]: null,
  [CaptureMetricName.InterruptCount]: 0,
  [CaptureMetricName.FailedTurnCount]: 0,
  [CaptureMetricName.ToolUseCount]: 0,
  [CaptureMetricName.PlanModePromptCount]: null,
  [CaptureMetricName.SubagentCount]: null,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildWorkingHabits", () => {
  test("drops the metrics the capture could not see and keeps zero counts", () => {
    const habits = buildWorkingHabits(HOOKS_ONLY_METRICS);
    expect(
      habits.map((habit) => ({
        kind: habit.kind,
        summary: habit.summary,
        stats: habit.stats.map((stat) => stat.kind),
      })),
    ).toEqual([
      {
        kind: WorkingHabitKind.Steering,
        summary: "No prompts sent.",
        stats: [WorkingHabitStatKind.Prompts, WorkingHabitStatKind.Interrupts],
      },
      {
        kind: WorkingHabitKind.Checking,
        summary: "Couldn't see their checks.",
        stats: [],
      },
      {
        kind: WorkingHabitKind.HandsOn,
        summary: "Couldn't see hand edits.",
        stats: [],
      },
      {
        kind: WorkingHabitKind.Delegating,
        summary: "The agent never took a turn.",
        stats: [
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
      ...HOOKS_ONLY_METRICS,
      [CaptureMetricName.PromptCount]: 24,
      [CaptureMetricName.PlanModePromptCount]: 3,
      [CaptureMetricName.MedianPromptGapMs]: 4 * 60 * 1000,
      [CaptureMetricName.ReviewAfterTurnRate]: 0.684,
      [CaptureMetricName.DiffReviewMs]: 12 * 60 * 1000,
      [CaptureMetricName.TerminalCommandCount]: 0,
      [CaptureMetricName.SubagentCount]: 1,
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

  test("reads hand edits once the editor saw them", () => {
    const habits = buildWorkingHabits({
      ...HOOKS_ONLY_METRICS,
      [CaptureMetricName.ManualLinesChanged]: 40,
      [CaptureMetricName.ManualSaveCount]: 6,
    });
    expect(habits[2]?.summary).toBe("Edited 40 lines by hand.");
    expect(habits[2]?.stats.map((stat) => stat.kind)).toEqual([
      WorkingHabitStatKind.HandEditedLines,
      WorkingHabitStatKind.ManualSaves,
    ]);
  });

  test("names failed turns in the delegating summary", () => {
    const habits = buildWorkingHabits({
      ...HOOKS_ONLY_METRICS,
      [CaptureMetricName.PromptCount]: 5,
      [CaptureMetricName.ToolUseCount]: 12,
      [CaptureMetricName.FailedTurnCount]: 2,
    });
    expect(habits[3]?.summary).toBe(
      "Handed off 12 tool calls across 5 prompts; 2 failed.",
    );
  });
});
