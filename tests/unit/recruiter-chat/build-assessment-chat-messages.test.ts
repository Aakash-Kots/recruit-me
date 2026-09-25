import { describe, expect, test } from "vitest";
import {
  CopilotMessagePayloadKind,
  CopilotMessageRole,
  CopilotMessageStatus,
  CopilotToolName,
} from "@/lib/enums/copilot";
import { buildAssessmentChatMessages } from "@/lib/helpers/recruiter-chat/build-assessment-chat-messages";
import type { ToolCompletionMessage } from "@/lib/types/ai";
import type { AssessmentChatHistoryMessage } from "@/lib/types/recruiter-chat";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function userRow(
  ordinal: number,
  text: string,
): AssessmentChatHistoryMessage {
  return {
    ordinal,
    role: CopilotMessageRole.User,
    status: CopilotMessageStatus.Completed,
    payload: { kind: CopilotMessagePayloadKind.User, text },
  };
}

function assistantRow(
  ordinal: number,
  text: string,
  status: CopilotMessageStatus = CopilotMessageStatus.Completed,
  reasoning = "",
): AssessmentChatHistoryMessage {
  return {
    ordinal,
    role: CopilotMessageRole.Assistant,
    status,
    payload: { kind: CopilotMessagePayloadKind.Text, text, reasoning },
  };
}

function toolRow(
  ordinal: number,
  parts: {
    callId: string;
    name: CopilotToolName;
    args: unknown;
    result: string;
    isError?: boolean;
  },
): AssessmentChatHistoryMessage {
  return {
    ordinal,
    role: CopilotMessageRole.Tool,
    status: CopilotMessageStatus.Completed,
    payload: {
      kind: CopilotMessagePayloadKind.Tool,
      callId: parts.callId,
      name: parts.name,
      args: parts.args,
      result: parts.result,
      truncated: false,
      isError: parts.isError ?? false,
    },
  };
}

function roles(messages: ToolCompletionMessage[]): string[] {
  return messages.map((message) => message.role);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildAssessmentChatMessages", () => {
  test("always opens with a single system turn", () => {
    const messages = buildAssessmentChatMessages({ history: [] });
    expect(messages).toHaveLength(1);
    expect(messages[0]?.role).toBe("system");
  });

  test("rebuilds a plain question-and-answer turn", () => {
    const messages = buildAssessmentChatMessages({
      history: [userRow(0, "what did they build?"), assistantRow(1, "a CLI.")],
    });

    expect(roles(messages)).toEqual(["system", "user", "assistant"]);
    expect(messages[1]?.content).toBe("what did they build?");
    expect(messages[2]?.content).toBe("a CLI.");
  });

  test("reconstructs a tool_calls block with its matching tool result and final answer", () => {
    const messages = buildAssessmentChatMessages({
      history: [
        userRow(0, "show the first commit"),
        toolRow(1, {
          callId: "call_a",
          name: CopilotToolName.ListCommits,
          args: { cursor: null, limit: 1 },
          result: '[{"sha":"abc"}]',
        }),
        assistantRow(2, "They opened with abc [C:abc]."),
      ],
    });

    expect(roles(messages)).toEqual([
      "system",
      "user",
      "assistant",
      "tool",
      "assistant",
    ]);

    const toolCall = messages[2];
    if (toolCall?.role !== "assistant") {
      throw new Error("expected an assistant tool_calls turn at index 2");
    }
    expect(toolCall.content).toBeNull();
    const call = toolCall.tool_calls?.[0];
    if (call?.type !== "function") {
      throw new Error("expected a function tool call");
    }
    expect(call.id).toBe("call_a");
    expect(call.function.name).toBe(CopilotToolName.ListCommits);
    expect(call.function.arguments).toBe(
      JSON.stringify({ cursor: null, limit: 1 }),
    );

    const toolResult = messages[3];
    if (toolResult?.role !== "tool") {
      throw new Error("expected a tool result turn at index 3");
    }
    expect(toolResult.tool_call_id).toBe("call_a");
    expect(toolResult.content).toContain("UNTRUSTED DATA");
    expect(toolResult.content).toContain('[{"sha":"abc"}]');

    expect(messages[4]?.content).toBe("They opened with abc [C:abc].");
  });

  test("rebuilds interleaved rounds as alternating assistant and tool messages", () => {
    const messages = buildAssessmentChatMessages({
      history: [
        userRow(0, "what did they build first?"),
        assistantRow(1, "Checking commits."),
        toolRow(2, {
          callId: "call_a",
          name: CopilotToolName.ListCommits,
          args: { cursor: null, limit: 1 },
          result: '[{"sha":"abc"}]',
        }),
        assistantRow(3, "Now the prompts."),
        toolRow(4, {
          callId: "call_b",
          name: CopilotToolName.GetHumanReview,
          args: {},
          result: "{}",
        }),
        assistantRow(5, "They started with a CLI [C:abc]."),
      ],
    });

    expect(roles(messages)).toEqual([
      "system",
      "user",
      "assistant",
      "tool",
      "assistant",
      "tool",
      "assistant",
    ]);

    const firstRound = messages[2];
    if (firstRound?.role !== "assistant") {
      throw new Error("expected an assistant tool_calls turn at index 2");
    }
    expect(firstRound.content).toBe("Checking commits.");
    expect(firstRound.tool_calls?.map((call) => call.id)).toEqual(["call_a"]);

    const secondRound = messages[4];
    if (secondRound?.role !== "assistant") {
      throw new Error("expected an assistant tool_calls turn at index 4");
    }
    expect(secondRound.content).toBe("Now the prompts.");
    expect(secondRound.tool_calls?.map((call) => call.id)).toEqual(["call_b"]);

    expect(messages[6]?.content).toBe("They started with a CLI [C:abc].");
  });

  test("skips empty segments and never replays reasoning to the model", () => {
    const messages = buildAssessmentChatMessages({
      history: [
        userRow(0, "show the first commit"),
        assistantRow(
          1,
          "",
          CopilotMessageStatus.Completed,
          "SECRET SCRATCHPAD",
        ),
        toolRow(2, {
          callId: "call_a",
          name: CopilotToolName.ListCommits,
          args: { cursor: null, limit: 1 },
          result: "[]",
        }),
        assistantRow(3, "No commits.", CopilotMessageStatus.Completed, "more"),
      ],
    });

    expect(roles(messages)).toEqual([
      "system",
      "user",
      "assistant",
      "tool",
      "assistant",
    ]);
    expect(messages[2]?.content).toBeNull();
    expect(JSON.stringify(messages)).not.toContain("SECRET SCRATCHPAD");
  });

  test("keeps a legacy turn with its answer row before the tools valid", () => {
    const messages = buildAssessmentChatMessages({
      history: [
        userRow(0, "show the first commit"),
        assistantRow(1, "They opened with abc."),
        toolRow(2, {
          callId: "call_a",
          name: CopilotToolName.ListCommits,
          args: { cursor: null, limit: 1 },
          result: "[]",
        }),
      ],
    });

    expect(roles(messages)).toEqual(["system", "user", "assistant", "tool"]);
    const answer = messages[2];
    if (answer?.role !== "assistant") {
      throw new Error("expected an assistant turn at index 2");
    }
    expect(answer.tool_calls?.map((call) => call.id)).toEqual(["call_a"]);
  });

  test("replays an error result unfenced, exactly as the live loop sent it", () => {
    const error = '{"error":{"code":"NOT_FOUND","message":"No such commit"}}';
    const messages = buildAssessmentChatMessages({
      history: [
        userRow(0, "show commit zzz"),
        toolRow(1, {
          callId: "call_a",
          name: CopilotToolName.ListCommits,
          args: { cursor: null, limit: 1 },
          result: error,
          isError: true,
        }),
        assistantRow(2, "That commit is not in the record."),
      ],
    });

    const toolResult = messages[3];
    if (toolResult?.role !== "tool") {
      throw new Error("expected a tool result turn at index 3");
    }
    expect(toolResult.content).toBe(error);
  });

  test("replays unparseable arguments verbatim rather than re-encoding them", () => {
    const messages = buildAssessmentChatMessages({
      history: [
        userRow(0, "show the first commit"),
        toolRow(1, {
          callId: "call_a",
          name: CopilotToolName.ListCommits,
          args: '{"limit": 1',
          result: "Arguments were not valid JSON",
          isError: true,
        }),
        assistantRow(2, "Retrying."),
      ],
    });

    const toolCall = messages[2];
    if (toolCall?.role !== "assistant") {
      throw new Error("expected an assistant tool_calls turn at index 2");
    }
    const call = toolCall.tool_calls?.[0];
    if (call?.type !== "function") {
      throw new Error("expected a function tool call");
    }
    expect(call.function.arguments).toBe('{"limit": 1');
  });

  test("joins a failed turn's segment prose into one partial answer", () => {
    const messages = buildAssessmentChatMessages({
      history: [
        userRow(0, "did it pass?"),
        assistantRow(1, "Checking the review."),
        toolRow(2, {
          callId: "call_x",
          name: CopilotToolName.GetHumanReview,
          args: {},
          result: "partial",
        }),
        assistantRow(3, "It", CopilotMessageStatus.Failed),
      ],
    });

    expect(roles(messages)).toEqual(["system", "user", "assistant"]);
    expect(messages[2]?.content).toBe("Checking the review.\n\nIt");
  });

  test("drops a failed turn's tool rows and notes the gap so no tool_call is unpaired", () => {
    const messages = buildAssessmentChatMessages({
      history: [
        userRow(0, "did it pass?"),
        toolRow(1, {
          callId: "call_x",
          name: CopilotToolName.GetHumanReview,
          args: {},
          result: "partial",
        }),
        assistantRow(2, "", CopilotMessageStatus.Failed),
      ],
    });

    expect(roles(messages)).toEqual(["system", "user", "assistant"]);
    expect(messages.some((message) => message.role === "tool")).toBe(false);
    expect(messages[2]?.content).toContain("did not complete");
  });

  test("emits only the question for a still-streaming trailing turn", () => {
    const messages = buildAssessmentChatMessages({
      history: [
        userRow(0, "first answered"),
        assistantRow(1, "here it is."),
        userRow(2, "second in flight"),
        assistantRow(3, "", CopilotMessageStatus.Streaming),
      ],
    });

    expect(roles(messages)).toEqual(["system", "user", "assistant", "user"]);
    expect(messages[3]?.content).toBe("second in flight");
  });
});
