import { describe, expect, test } from "vitest";
import { CAPTURE_MESSAGE_TEXT_MAX_CHARS } from "@/lib/constants/capture";
import { AgentSpanKind, AgentTurnOutcome } from "@/lib/enums/capture";
import {
  ClaudeHookEventName,
  ClaudePermissionMode,
  ClaudeStopFailureKind,
} from "@/lib/enums/harness";
import type { ClaudeHookEvent } from "@/lib/schemas";
import type { ProjectedAgentTurnRow } from "@/lib/types/capture";
import {
  postToolUseEditFixture,
  postToolUseFailureFixture,
  preToolUseEditFixture,
  sessionEndFixture,
  sessionStartStartupFixture,
  stopFailureAuthenticationFixture,
  stopFailureRateLimitFixture,
  stopFixture,
  subagentStartFixture,
  subagentStopFixture,
  userPromptExpansionFixture,
  userPromptSubmitFixture,
  userPromptSubmitPlanModeFixture,
} from "../harness/claude-hook-fixtures";
import { atOffset, type HookStep, projectHooks } from "./_capture-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SECOND_PROMPT: ClaudeHookEvent = {
  ...userPromptSubmitFixture,
  prompt_id: "prompt_02SECOND",
  prompt: "now add a test for it",
};

const EXIT_PLAN_MODE_POST: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.PostToolUse,
  session_id: userPromptSubmitFixture.session_id,
  cwd: userPromptSubmitFixture.cwd,
  prompt_id: userPromptSubmitFixture.prompt_id,
  tool_name: "ExitPlanMode",
  tool_use_id: "toolu_01PLAN",
  tool_input: { plan: "1. Add multiply. 2. Test it." },
  tool_response: "User approved the plan.",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

async function projectOnlyTurn(
  steps: readonly HookStep[],
): Promise<ProjectedAgentTurnRow> {
  const { turns } = await projectHooks(steps);
  const [turn] = turns.rows;
  if (turns.rows.length !== 1 || !turn) {
    throw new Error(`expected one turn, got ${turns.rows.length}`);
  }
  return turn;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("projectTurns", () => {
  test("a Stop completes the turn with the final reply", async () => {
    const turn = await projectOnlyTurn([
      { event: sessionStartStartupFixture, atMs: 0 },
      { event: userPromptSubmitFixture, atMs: 1_000 },
      { event: stopFixture, atMs: 9_000 },
    ]);
    expect(turn).toMatchObject({
      ordinal: 1,
      promptText: "add a rate limit to the login route",
      outcome: AgentTurnOutcome.Completed,
      failureKind: null,
      startedAt: atOffset(1_000),
      endedAt: atOffset(9_000),
      finalReply: "Done — the login route is now rate limited.",
      finalReplyTruncated: false,
    });
  });

  test.each([
    {
      name: "a legacy error_type",
      stop: stopFailureRateLimitFixture,
      kind: ClaudeStopFailureKind.RateLimit,
    },
    {
      name: "an error",
      stop: stopFailureAuthenticationFixture,
      kind: ClaudeStopFailureKind.AuthenticationFailed,
    },
    {
      name: "an unknown error",
      stop: { ...stopFailureAuthenticationFixture, error: "solar_flare" },
      kind: ClaudeStopFailureKind.Other,
    },
  ])("a StopFailure with $name fails the turn", async ({ stop, kind }) => {
    const turn = await projectOnlyTurn([
      { event: userPromptSubmitFixture, atMs: 0 },
      { event: stop, atMs: 2_000 },
    ]);
    expect(turn.outcome).toBe(AgentTurnOutcome.Failed);
    expect(turn.failureKind).toBe(kind);
    expect(turn.endedAt).toEqual(atOffset(2_000));
  });

  test("the next prompt interrupts a turn with no Stop", async () => {
    const { turns } = await projectHooks([
      { event: userPromptSubmitFixture, atMs: 0 },
      { event: SECOND_PROMPT, atMs: 5_000 },
    ]);
    expect(
      turns.rows.map(({ ordinal, outcome, endedAt }) => ({
        ordinal,
        outcome,
        endedAt,
      })),
    ).toEqual([
      {
        ordinal: 1,
        outcome: AgentTurnOutcome.Interrupted,
        endedAt: atOffset(5_000),
      },
      { ordinal: 2, outcome: AgentTurnOutcome.Open, endedAt: null },
    ]);
  });

  test("SessionEnd interrupts the open turn", async () => {
    const turn = await projectOnlyTurn([
      { event: userPromptSubmitFixture, atMs: 0 },
      { event: sessionEndFixture, atMs: 3_000 },
    ]);
    expect(turn.outcome).toBe(AgentTurnOutcome.Interrupted);
    expect(turn.endedAt).toEqual(atOffset(3_000));
  });

  test("an is_interrupt failure marks a stopped turn interrupted", async () => {
    const turn = await projectOnlyTurn([
      { event: userPromptSubmitFixture, atMs: 0 },
      {
        event: { ...postToolUseFailureFixture, is_interrupt: true },
        atMs: 2_000,
      },
      { event: stopFixture, atMs: 3_000 },
    ]);
    expect(turn.outcome).toBe(AgentTurnOutcome.Interrupted);
    expect(turn.endedAt).toEqual(atOffset(3_000));
  });

  test("an interrupt in a turn with no Stop ends it at the interrupt", async () => {
    const turn = await projectOnlyTurn([
      { event: userPromptSubmitFixture, atMs: 0 },
      {
        event: { ...postToolUseFailureFixture, is_interrupt: true },
        atMs: 2_000,
      },
    ]);
    expect(turn.outcome).toBe(AgentTurnOutcome.Interrupted);
    expect(turn.endedAt).toEqual(atOffset(2_000));
  });

  test("a blocked prompt is a turn of its own with no spans", async () => {
    const { turns, spans } = await projectHooks([
      { event: userPromptSubmitFixture, atMs: 0, blocked: true },
      { event: userPromptSubmitFixture, atMs: 1_000 },
      { event: postToolUseEditFixture, atMs: 2_000 },
      { event: stopFixture, atMs: 3_000 },
    ]);
    const [blocked, allowed] = turns.rows;
    expect(blocked).toMatchObject({
      ordinal: 1,
      outcome: AgentTurnOutcome.Blocked,
      endedAt: atOffset(0),
    });
    expect(allowed).toMatchObject({
      ordinal: 2,
      outcome: AgentTurnOutcome.Completed,
    });
    expect(spans.map(({ turnId }) => turnId)).toEqual([allowed?.id]);
  });

  test("a turn with no closing hook stays open", async () => {
    const turn = await projectOnlyTurn([
      { event: userPromptSubmitFixture, atMs: 0 },
      { event: postToolUseEditFixture, atMs: 1_000 },
    ]);
    expect(turn.outcome).toBe(AgentTurnOutcome.Open);
    expect(turn.endedAt).toBeNull();
  });

  test("the expansion before a prompt names its command", async () => {
    const turn = await projectOnlyTurn([
      { event: userPromptExpansionFixture, atMs: 0 },
      { event: userPromptSubmitFixture, atMs: 100 },
      { event: stopFixture, atMs: 2_000 },
    ]);
    expect(turn.expandedCommand).toBe("greet");
  });

  test("an approved plan is kept whole, and flagged when it hit the capture cap", async () => {
    const shortPlan = await projectOnlyTurn([
      { event: userPromptSubmitPlanModeFixture, atMs: 0 },
      { event: EXIT_PLAN_MODE_POST, atMs: 1_000 },
    ]);
    expect(shortPlan.planText).toBe("1. Add multiply. 2. Test it.");
    expect(shortPlan.planTruncated).toBe(false);

    const longPlan = await projectOnlyTurn([
      { event: userPromptSubmitPlanModeFixture, atMs: 0 },
      {
        event: {
          ...EXIT_PLAN_MODE_POST,
          tool_input: { plan: "x".repeat(5_000) },
        },
        atMs: 1_000,
      },
    ]);
    expect(longPlan.planText).toHaveLength(5_000);
    expect(longPlan.planTruncated).toBe(false);

    const cappedPlan = await projectOnlyTurn([
      { event: userPromptSubmitPlanModeFixture, atMs: 0 },
      {
        event: {
          ...EXIT_PLAN_MODE_POST,
          tool_input: { plan: "x".repeat(CAPTURE_MESSAGE_TEXT_MAX_CHARS + 1) },
        },
        atMs: 1_000,
      },
    ]);
    expect(cappedPlan.planTruncated).toBe(true);
  });

  test("permission_mode is read off the prompt, an unknown one as null", async () => {
    const plan = await projectOnlyTurn([
      { event: userPromptSubmitPlanModeFixture, atMs: 0 },
    ]);
    expect(plan.permissionMode).toBe(ClaudePermissionMode.Plan);

    const unknown = await projectOnlyTurn([
      {
        event: { ...userPromptSubmitFixture, permission_mode: "yolo" },
        atMs: 0,
      },
    ]);
    expect(unknown.permissionMode).toBeNull();
  });

  test("a sub-agent's work lands on the parent's turn and does not close it", async () => {
    const subagentEdit: ClaudeHookEvent = {
      ...preToolUseEditFixture,
      agent_id: "a9465b0fec5bb2d25",
      agent_type: "Explore",
    };
    const { turns, spans, events } = await projectHooks([
      { event: userPromptSubmitFixture, atMs: 0 },
      { event: subagentStartFixture, atMs: 1_000 },
      { event: subagentEdit, atMs: 2_000 },
      { event: subagentStopFixture, atMs: 3_000 },
      { event: stopFixture, atMs: 4_000 },
    ]);
    const [turn] = turns.rows;
    expect(turns.rows).toHaveLength(1);
    expect(turn?.outcome).toBe(AgentTurnOutcome.Completed);
    expect(turn?.endedAt).toEqual(atOffset(4_000));
    expect(
      new Set(events.map(({ id }) => turns.turnIdByEventId.get(id))),
    ).toEqual(new Set([turn?.id]));
    expect(spans.map(({ kind, turnId }) => ({ kind, turnId }))).toEqual(
      expect.arrayContaining([
        { kind: AgentSpanKind.Subagent, turnId: turn?.id },
        { kind: AgentSpanKind.ToolCall, turnId: turn?.id },
      ]),
    );
  });
});
