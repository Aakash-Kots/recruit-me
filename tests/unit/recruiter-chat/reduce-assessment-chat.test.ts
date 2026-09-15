import { describe, expect, test } from "vitest";
import { RECRUITER_CHAT_PROTOCOL_VERSION } from "@/lib/constants/recruiter-chat";
import {
  AssessmentChatConnectionStatus,
  AssessmentChatDispatchKind,
  AssessmentChatMessagePayloadKind,
  AssessmentChatMessageRole,
  AssessmentChatMessageStatus,
  RecruiterChatServerFrameKind,
  RecruiterChatToolName,
} from "@/lib/enums/recruiter-chat";
import {
  EMPTY_ASSESSMENT_CHAT_STATE,
  reduceAssessmentChat,
} from "@/lib/helpers/recruiter-chat/reduce-assessment-chat";
import type { AssessmentChatServerFrame } from "@/lib/schemas";
import type {
  AssessmentChatState,
  AssessmentChatTextMessageView,
  AssessmentChatToolMessageView,
} from "@/lib/types/recruiter-chat";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function serverFrame(frame: AssessmentChatServerFrame): {
  kind: AssessmentChatDispatchKind.ServerFrame;
  frame: AssessmentChatServerFrame;
} {
  return { kind: AssessmentChatDispatchKind.ServerFrame, frame };
}

function textAt(
  state: AssessmentChatState,
  ordinal: number,
): AssessmentChatTextMessageView {
  const row = state.messages.find((message) => message.ordinal === ordinal);
  if (row?.kind !== AssessmentChatMessagePayloadKind.Text) {
    throw new Error(`expected a text row at ordinal ${ordinal}`);
  }
  return row;
}

function toolAt(
  state: AssessmentChatState,
  ordinal: number,
): AssessmentChatToolMessageView {
  const row = state.messages.find((message) => message.ordinal === ordinal);
  if (row?.kind !== AssessmentChatMessagePayloadKind.Tool) {
    throw new Error(`expected a tool row at ordinal ${ordinal}`);
  }
  return row;
}

const V = RECRUITER_CHAT_PROTOCOL_VERSION;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("reduceAssessmentChat", () => {
  test("appends an optimistic user row at the next ordinal and arms the turn", () => {
    const next = reduceAssessmentChat(EMPTY_ASSESSMENT_CHAT_STATE, {
      kind: AssessmentChatDispatchKind.UserMessageSent,
      text: "what did they build first?",
    });

    const row = textAt(next, 0);
    expect(row.role).toBe(AssessmentChatMessageRole.User);
    expect(row.text).toBe("what did they build first?");
    expect(next.isTurnActive).toBe(true);
  });

  test("accumulates delta text into one streaming assistant row", () => {
    const first = reduceAssessmentChat(
      EMPTY_ASSESSMENT_CHAT_STATE,
      serverFrame({
        v: V,
        seq: 1,
        kind: RecruiterChatServerFrameKind.Delta,
        ordinal: 1,
        text: "They ",
      }),
    );
    const second = reduceAssessmentChat(
      first,
      serverFrame({
        v: V,
        seq: 2,
        kind: RecruiterChatServerFrameKind.Delta,
        ordinal: 1,
        text: "started with tests.",
      }),
    );

    const row = textAt(second, 1);
    expect(row.text).toBe("They started with tests.");
    expect(row.status).toBe(AssessmentChatMessageStatus.Streaming);
    expect(second.lastSeq).toBe(2);
  });

  test("ignores a replayed frame at or below the last folded seq", () => {
    const first = reduceAssessmentChat(
      EMPTY_ASSESSMENT_CHAT_STATE,
      serverFrame({
        v: V,
        seq: 5,
        kind: RecruiterChatServerFrameKind.Delta,
        ordinal: 1,
        text: "answer",
      }),
    );
    const replayed = reduceAssessmentChat(
      first,
      serverFrame({
        v: V,
        seq: 5,
        kind: RecruiterChatServerFrameKind.Delta,
        ordinal: 1,
        text: "answer",
      }),
    );

    expect(textAt(replayed, 1).text).toBe("answer");
  });

  test("fills a tool card's result when the tool_result frame arrives", () => {
    const called = reduceAssessmentChat(
      EMPTY_ASSESSMENT_CHAT_STATE,
      serverFrame({
        v: V,
        seq: 1,
        kind: RecruiterChatServerFrameKind.ToolCall,
        ordinal: 2,
        callId: "call_a",
        name: RecruiterChatToolName.ListCommits,
        args: { cursor: null, limit: null },
      }),
    );
    expect(toolAt(called, 2).result).toBeNull();

    const resulted = reduceAssessmentChat(
      called,
      serverFrame({
        v: V,
        seq: 2,
        kind: RecruiterChatServerFrameKind.ToolResult,
        ordinal: 2,
        callId: "call_a",
        name: RecruiterChatToolName.ListCommits,
        result: "[]",
        truncated: false,
      }),
    );

    expect(toolAt(resulted, 2).result).toBe("[]");
  });

  test("marks the assistant row completed and stands the turn down on done", () => {
    const streaming = reduceAssessmentChat(
      EMPTY_ASSESSMENT_CHAT_STATE,
      serverFrame({
        v: V,
        seq: 1,
        kind: RecruiterChatServerFrameKind.Delta,
        ordinal: 1,
        text: "done answer",
      }),
    );
    const done = reduceAssessmentChat(
      streaming,
      serverFrame({
        v: V,
        seq: 2,
        kind: RecruiterChatServerFrameKind.Done,
        ordinal: 1,
        modelId: "moonshotai/kimi-k2-thinking",
        promptTokens: 10,
        completionTokens: 20,
      }),
    );

    expect(textAt(done, 1).status).toBe(AssessmentChatMessageStatus.Completed);
    expect(done.isTurnActive).toBe(false);
  });

  test("surfaces the message and fails the row on a failed frame", () => {
    const failed = reduceAssessmentChat(
      EMPTY_ASSESSMENT_CHAT_STATE,
      serverFrame({
        v: V,
        seq: 1,
        kind: RecruiterChatServerFrameKind.Failed,
        ordinal: 1,
        message: "rate limited",
      }),
    );

    expect(failed.error).toBe("rate limited");
    expect(textAt(failed, 1).status).toBe(AssessmentChatMessageStatus.Failed);
    expect(failed.isTurnActive).toBe(false);
  });

  test("loads history sorted by ordinal and keeps the connection status", () => {
    const connected: AssessmentChatState = {
      ...EMPTY_ASSESSMENT_CHAT_STATE,
      connection: AssessmentChatConnectionStatus.Open,
    };
    const loaded = reduceAssessmentChat(connected, {
      kind: AssessmentChatDispatchKind.ThreadLoaded,
      thread: {
        threadId: "thread_1",
        title: "First question",
        messages: [
          {
            kind: AssessmentChatMessagePayloadKind.Text,
            ordinal: 1,
            role: AssessmentChatMessageRole.Assistant,
            status: AssessmentChatMessageStatus.Completed,
            text: "answer",
          },
          {
            kind: AssessmentChatMessagePayloadKind.Text,
            ordinal: 0,
            role: AssessmentChatMessageRole.User,
            status: AssessmentChatMessageStatus.Completed,
            text: "question",
          },
        ],
      },
    });

    expect(loaded.threadId).toBe("thread_1");
    expect(loaded.messages.map((message) => message.ordinal)).toEqual([0, 1]);
    expect(loaded.connection).toBe(AssessmentChatConnectionStatus.Open);
    expect(loaded.isTurnActive).toBe(false);
  });

  test("reset clears the thread but preserves the live connection", () => {
    const populated = reduceAssessmentChat(
      { ...EMPTY_ASSESSMENT_CHAT_STATE, connection: AssessmentChatConnectionStatus.Open },
      {
        kind: AssessmentChatDispatchKind.UserMessageSent,
        text: "hello",
      },
    );
    const reset = reduceAssessmentChat(populated, {
      kind: AssessmentChatDispatchKind.ThreadReset,
    });

    expect(reset.messages).toEqual([]);
    expect(reset.threadId).toBeNull();
    expect(reset.connection).toBe(AssessmentChatConnectionStatus.Open);
  });
});
