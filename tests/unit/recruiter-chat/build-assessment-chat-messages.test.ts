import { describe, expect, test } from "vitest";
import {
  AssessmentChatMessagePayloadKind,
  AssessmentChatMessageRole,
  AssessmentChatMessageStatus,
  RecruiterChatToolName,
} from "@/lib/enums/recruiter-chat";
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
    role: AssessmentChatMessageRole.User,
    status: AssessmentChatMessageStatus.Completed,
    payload: { kind: AssessmentChatMessagePayloadKind.Text, text },
  };
}

function assistantRow(
  ordinal: number,
  text: string,
  status: AssessmentChatMessageStatus = AssessmentChatMessageStatus.Completed,
): AssessmentChatHistoryMessage {
  return {
    ordinal,
    role: AssessmentChatMessageRole.Assistant,
    status,
    payload: { kind: AssessmentChatMessagePayloadKind.Text, text },
  };
}

function toolRow(
  ordinal: number,
  parts: {
    callId: string;
    name: RecruiterChatToolName;
    args: unknown;
    result: string;
  },
): AssessmentChatHistoryMessage {
  return {
    ordinal,
    role: AssessmentChatMessageRole.Tool,
    status: AssessmentChatMessageStatus.Completed,
    payload: {
      kind: AssessmentChatMessagePayloadKind.Tool,
      callId: parts.callId,
      name: parts.name,
      args: parts.args,
      result: parts.result,
      truncated: false,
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
          name: RecruiterChatToolName.ListCommits,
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
    expect(call.function.name).toBe(RecruiterChatToolName.ListCommits);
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

  test("drops a failed turn's tool rows and notes the gap so no tool_call is unpaired", () => {
    const messages = buildAssessmentChatMessages({
      history: [
        userRow(0, "did it pass?"),
        toolRow(1, {
          callId: "call_x",
          name: RecruiterChatToolName.GetHumanReview,
          args: {},
          result: "partial",
        }),
        assistantRow(2, "", AssessmentChatMessageStatus.Failed),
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
        assistantRow(3, "", AssessmentChatMessageStatus.Streaming),
      ],
    });

    expect(roles(messages)).toEqual(["system", "user", "assistant", "user"]);
    expect(messages[3]?.content).toBe("second in flight");
  });
});
