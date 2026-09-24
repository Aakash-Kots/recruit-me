import { describe, expect, test } from "vitest";
import { AssessmentEnvironment } from "@/lib/enums/assessments";
import { AgentProviderKind, AgentSessionStatus } from "@/lib/enums/workbench";
import { describePreferredHarness } from "@/lib/helpers/workbench/describe-preferred-harness";
import type { WorkbenchSessionSummary } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One agent session with test defaults; only the provider and turns vary. */
function buildSession(
  provider: AgentProviderKind,
  turnCount: number,
): WorkbenchSessionSummary {
  return {
    id: `session-${provider}-${turnCount}`,
    worktreeId: "wt-1",
    worktreeName: "main",
    title: "Session",
    status: AgentSessionStatus.Idle,
    parentAgentSessionId: null,
    agentType: null,
    model: null,
    provider,
    turnCount,
    inputTokens: 0,
    outputTokens: 0,
    reportedCostNanoUsd: 0,
    createdAt: new Date("2026-09-01T00:00:00Z"),
    lastMessageAt: null,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("describePreferredHarness", () => {
  test("names the provider that took most of the turns, not most of the sessions", () => {
    expect(
      describePreferredHarness({
        environment: AssessmentEnvironment.OwnHarness,
        sessions: [
          buildSession(AgentProviderKind.Copilot, 2),
          buildSession(AgentProviderKind.Copilot, 1),
          buildSession(AgentProviderKind.ClaudeCode, 9),
        ],
      }),
    ).toEqual({ value: "Own harness · Claude Code", detail: "9 of 12 agent turns" });
  });

  test("gives every turn to a sole provider", () => {
    expect(
      describePreferredHarness({
        environment: AssessmentEnvironment.Workbench,
        sessions: [buildSession(AgentProviderKind.ClaudeCode, 4)],
      }),
    ).toEqual({ value: "Workbench · Claude Code", detail: "4 agent turns" });
  });

  test("breaks a tie by the provider enum's order", () => {
    expect(
      describePreferredHarness({
        environment: AssessmentEnvironment.OwnHarness,
        sessions: [
          buildSession(AgentProviderKind.Copilot, 3),
          buildSession(AgentProviderKind.ClaudeCode, 3),
        ],
      }).value,
    ).toBe("Own harness · Claude Code");
  });

  test("falls back to the environment when no turns were taken", () => {
    expect(
      describePreferredHarness({
        environment: AssessmentEnvironment.Workbench,
        sessions: [buildSession(AgentProviderKind.ClaudeCode, 0)],
      }),
    ).toEqual({ value: "Workbench", detail: "No agent turns recorded" });
  });
});
