import { describe, expect, test } from "vitest";
import {
  CopilotMessagePayloadKind,
  CopilotMessageStatus,
  CopilotToolName,
} from "@/lib/enums/copilot";
import { groupCopilotTurns } from "@/lib/helpers/copilot/group-copilot-turns";
import type {
  CopilotTextMessageView,
  CopilotToolMessageView,
  CopilotUserMessageView,
} from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function user(
  ordinal: number,
  status = CopilotMessageStatus.Completed,
): CopilotUserMessageView {
  return {
    kind: CopilotMessagePayloadKind.User,
    ordinal,
    status,
    text: `question ${ordinal}`,
    focus: [],
  };
}

function text(
  ordinal: number,
  status = CopilotMessageStatus.Completed,
  durationMs: number | null = null,
): CopilotTextMessageView {
  return {
    kind: CopilotMessagePayloadKind.Text,
    ordinal,
    status,
    text: `answer ${ordinal}`,
    reasoning: "",
    durationMs,
  };
}

function tool(
  ordinal: number,
  status = CopilotMessageStatus.Completed,
): CopilotToolMessageView {
  return {
    kind: CopilotMessagePayloadKind.Tool,
    ordinal,
    status,
    callId: `call_${ordinal}`,
    name: CopilotToolName.ListCommits,
    args: { assessmentId: "a1" },
    result: "[]",
    truncated: false,
    isError: false,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("groupCopilotTurns", () => {
  test("splits interleaved rounds into steps and segments per question", () => {
    const turns = groupCopilotTurns([
      user(0),
      text(1),
      tool(2),
      tool(3),
      text(4, CopilotMessageStatus.Completed, 4_200),
      user(5),
      text(6, CopilotMessageStatus.Completed, 900),
    ]);

    expect(turns).toHaveLength(2);
    expect(turns[0]?.user.ordinal).toBe(0);
    expect(turns[0]?.steps.map((row) => row.ordinal)).toEqual([2, 3]);
    expect(turns[0]?.segments.map((row) => row.ordinal)).toEqual([1, 4]);
    expect(turns[0]?.status).toBe(CopilotMessageStatus.Completed);
    expect(turns[0]?.durationMs).toBe(4_200);
    expect(turns[1]?.steps).toEqual([]);
    expect(turns[1]?.durationMs).toBe(900);
  });

  test("a failed or canceled row fails the turn and drops its duration", () => {
    const [turn] = groupCopilotTurns([
      user(0),
      tool(1),
      text(2, CopilotMessageStatus.Failed, 1_000),
    ]);

    expect(turn?.status).toBe(CopilotMessageStatus.Failed);
    expect(turn?.durationMs).toBeNull();
  });

  test("a turn still waiting on a tool or a segment streams", () => {
    const [waitingOnTool] = groupCopilotTurns([
      user(0),
      tool(1, CopilotMessageStatus.Streaming),
    ]);
    const [optimistic] = groupCopilotTurns([
      user(0, CopilotMessageStatus.Streaming),
    ]);

    expect(waitingOnTool?.status).toBe(CopilotMessageStatus.Streaming);
    expect(optimistic?.status).toBe(CopilotMessageStatus.Streaming);
    expect(optimistic?.segments).toEqual([]);
  });

  test("drops rows that precede the first prompt", () => {
    const turns = groupCopilotTurns([text(0), user(1), text(2)]);

    expect(turns).toHaveLength(1);
    expect(turns[0]?.segments.map((row) => row.ordinal)).toEqual([2]);
  });
});
