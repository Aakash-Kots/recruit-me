import { describe, expect, test } from "vitest";
import {
  toAgentMessageId,
  toPendingAgentMessageId,
} from "@/lib/helpers/workbench/to-agent-message-id";

describe("toAgentMessageId", () => {
  test("derives the same id for the same ordinal every time", () => {
    const input = { agentSessionId: "as_1", ordinal: 7 };

    expect(toAgentMessageId(input)).toBe("as_1:7");
    expect(toAgentMessageId(input)).toBe(toAgentMessageId(input));
  });

  test("keeps two sessions at the same ordinal apart", () => {
    expect(toAgentMessageId({ agentSessionId: "as_1", ordinal: 3 })).not.toBe(
      toAgentMessageId({ agentSessionId: "as_2", ordinal: 3 }),
    );
  });
});

describe("toPendingAgentMessageId", () => {
  test("keys a pending prompt by the request that sent it", () => {
    expect(
      toPendingAgentMessageId({ agentSessionId: "as_1", requestId: "req_9" }),
    ).toBe("as_1:pending:req_9");
  });

  test("cannot collide with an accepted message of the same session", () => {
    const pending = toPendingAgentMessageId({
      agentSessionId: "as_1",
      requestId: "42",
    });

    expect(pending).not.toBe(
      toAgentMessageId({ agentSessionId: "as_1", ordinal: 42 }),
    );
  });
});
