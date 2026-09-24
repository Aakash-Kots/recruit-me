import { describe, expect, test } from "vitest";
import { describeWorkingStyle } from "@/lib/helpers/workbench/describe-working-style";
import type { WorkbenchMetricsView } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EMPTY_METRICS: WorkbenchMetricsView = {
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

describe("describeWorkingStyle", () => {
  test("says nothing was captured before any activity", () => {
    expect(describeWorkingStyle(EMPTY_METRICS)).toBe(
      "No agent activity captured yet.",
    );
  });

  test("notes prompts the agent has not acted on yet", () => {
    expect(describeWorkingStyle({ ...EMPTY_METRICS, promptCount: 2 })).toBe(
      "Sent 2 prompts; the agent has not taken a turn yet.",
    );
  });

  test("reads agent-only work with its prompting cadence", () => {
    expect(
      describeWorkingStyle({
        ...EMPTY_METRICS,
        promptCount: 4,
        medianPromptGapMs: 31_000,
        agentTurnCount: 3,
      }),
    ).toBe("Worked through the agent, steering with 4 prompts about 31.0 s apart.");
  });

  test("reads a mix of hand edits and agent turns", () => {
    expect(
      describeWorkingStyle({
        ...EMPTY_METRICS,
        promptCount: 1,
        agentTurnCount: 1,
        manualLinesChanged: 40,
      }),
    ).toBe("Mixed hand edits with agent work, steering with 1 prompt.");
  });

  test("reads hand-only work without prompts", () => {
    expect(
      describeWorkingStyle({ ...EMPTY_METRICS, manualLinesChanged: 12 }),
    ).toBe("Worked by hand.");
  });
});
