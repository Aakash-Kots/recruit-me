import { describe, expect, test } from "vitest";
import {
  CopilotMessagePayloadKind,
  CopilotMessageStatus,
} from "@/lib/enums/copilot";
import { areCopilotTurnsEqual } from "@/lib/helpers/copilot/are-copilot-turns-equal";
import { groupCopilotTurns } from "@/lib/helpers/copilot/group-copilot-turns";
import type {
  CopilotMessageView,
  CopilotTextMessageView,
  CopilotTurnView,
  CopilotUserMessageView,
} from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function user(ordinal: number): CopilotUserMessageView {
  return {
    kind: CopilotMessagePayloadKind.User,
    sentAt: "2026-10-06T09:00:00.000Z",
    ordinal,
    status: CopilotMessageStatus.Completed,
    text: `question ${ordinal}`,
    focus: [],
  };
}

function text(ordinal: number, body: string): CopilotTextMessageView {
  return {
    kind: CopilotMessagePayloadKind.Text,
    ordinal,
    status: CopilotMessageStatus.Streaming,
    text: body,
    durationMs: null,
    failure: null,
  };
}

function firstTurnOf(messages: CopilotMessageView[]): CopilotTurnView {
  const [turn] = groupCopilotTurns(messages);
  if (turn === undefined) throw new Error("expected a turn");
  return turn;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("areCopilotTurnsEqual", () => {
  const firstQuestion = user(0);
  const firstAnswer = text(1, "Priya leads.");
  const secondQuestion = user(2);

  test("a regrouped turn holding the same rows is equal", () => {
    const messages = [firstQuestion, firstAnswer, secondQuestion];
    const before = firstTurnOf(messages);
    const after = firstTurnOf([...messages, text(3, "Streaming")]);

    expect(before).not.toBe(after);
    expect(areCopilotTurnsEqual(before, after)).toBe(true);
  });

  test("a turn whose segment grew is not equal", () => {
    const before = firstTurnOf([firstQuestion, firstAnswer]);
    const after = firstTurnOf([firstQuestion, text(1, "Priya leads by far.")]);

    expect(areCopilotTurnsEqual(before, after)).toBe(false);
  });

  test("a turn that gained a row is not equal", () => {
    const before = firstTurnOf([firstQuestion, firstAnswer]);
    const after = firstTurnOf([firstQuestion, firstAnswer, text(2, "More.")]);

    expect(areCopilotTurnsEqual(before, after)).toBe(false);
  });
});
