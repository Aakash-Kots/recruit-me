import { describe, expect, test } from "vitest";
import {
  CopilotActionKind,
  CopilotActionStatus,
  CopilotMessagePayloadKind,
  CopilotMessageStatus,
  CopilotToolName,
  CopilotTurnFailure,
} from "@/lib/enums/copilot";
import { groupCopilotTurns } from "@/lib/helpers/copilot/group-copilot-turns";
import type { CopilotActionView } from "@/lib/schemas";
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
    sentAt: "2026-10-06T09:00:00.000Z",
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
    durationMs,
    failure: null,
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
    action: null,
  };
}

function proposal(
  ordinal: number,
  action: CopilotActionView | null,
): CopilotToolMessageView {
  return {
    ...tool(ordinal),
    name: CopilotToolName.AddRoleCandidateNote,
    args: {
      roleCandidateId: "role_candidate_1",
      body: "Strong on systems design.",
    },
    isError: action === null,
    action,
  };
}

function noteAction(callId: string): CopilotActionView {
  return {
    id: `action_${callId}`,
    callId,
    status: CopilotActionStatus.Pending,
    preview: {
      kind: CopilotActionKind.AddRoleCandidateNote,
      candidateName: "Priya Shah",
      roleName: "Backend Engineer",
      body: "Strong on systems design.",
    },
    outcome: null,
    errorMessage: null,
    proposedAt: new Date("2026-09-26T10:00:00.000Z"),
    expiresAt: new Date("2026-09-27T10:00:00.000Z"),
    decidedAt: null,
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
    expect(turns[0]?.failure).toBeNull();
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

  test("a failed turn takes its failed round's reason", () => {
    const [turn] = groupCopilotTurns([
      user(0),
      text(1),
      {
        ...text(2, CopilotMessageStatus.Failed),
        failure: CopilotTurnFailure.Canceled,
      },
    ]);

    expect(turn?.failure).toBe(CopilotTurnFailure.Canceled);
  });

  test("a turn failed with no answer row falls back to errored", () => {
    const [turn] = groupCopilotTurns([user(0, CopilotMessageStatus.Failed)]);

    expect(turn?.status).toBe(CopilotMessageStatus.Failed);
    expect(turn?.failure).toBe(CopilotTurnFailure.Errored);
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

  test("a stored proposal is an action card, not a step", () => {
    const [turn] = groupCopilotTurns([
      user(0),
      tool(1),
      proposal(2, noteAction("call_2")),
      proposal(3, noteAction("call_3")),
      text(4),
    ]);

    expect(turn?.steps.map((row) => row.ordinal)).toEqual([1]);
    expect(turn?.actions.map((row) => row.ordinal)).toEqual([2, 3]);
  });

  test("a proposal the preflight refused stays a step", () => {
    const [turn] = groupCopilotTurns([user(0), proposal(1, null), text(2)]);

    expect(turn?.steps.map((row) => row.ordinal)).toEqual([1]);
    expect(turn?.actions).toEqual([]);
  });

  test("drops rows that precede the first prompt", () => {
    const turns = groupCopilotTurns([text(0), user(1), text(2)]);

    expect(turns).toHaveLength(1);
    expect(turns[0]?.segments.map((row) => row.ordinal)).toEqual([2]);
  });
});
