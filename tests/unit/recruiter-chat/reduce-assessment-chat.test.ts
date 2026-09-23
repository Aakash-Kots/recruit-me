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

  test("accumulates reasoning apart from the answer text on the same row", () => {
    const thought = reduceAssessmentChat(
      EMPTY_ASSESSMENT_CHAT_STATE,
      serverFrame({
        v: V,
        seq: 1,
        kind: RecruiterChatServerFrameKind.ReasoningDelta,
        ordinal: 1,
        text: "Check the ",
      }),
    );
    const moreThought = reduceAssessmentChat(
      thought,
      serverFrame({
        v: V,
        seq: 2,
        kind: RecruiterChatServerFrameKind.ReasoningDelta,
        ordinal: 1,
        text: "commits first.",
      }),
    );
    const answered = reduceAssessmentChat(
      moreThought,
      serverFrame({
        v: V,
        seq: 3,
        kind: RecruiterChatServerFrameKind.Delta,
        ordinal: 1,
        text: "Looking at commits.",
      }),
    );

    const row = textAt(answered, 1);
    expect(row.reasoning).toBe("Check the commits first.");
    expect(row.text).toBe("Looking at commits.");
    expect(row.status).toBe(AssessmentChatMessageStatus.Streaming);
  });

  test("settles a round's segment once its tool call arrives", () => {
    const narrated = reduceAssessmentChat(
      EMPTY_ASSESSMENT_CHAT_STATE,
      serverFrame({
        v: V,
        seq: 1,
        kind: RecruiterChatServerFrameKind.Delta,
        ordinal: 1,
        text: "Checking commits.",
      }),
    );
    const called = reduceAssessmentChat(
      narrated,
      serverFrame({
        v: V,
        seq: 2,
        kind: RecruiterChatServerFrameKind.ToolCall,
        ordinal: 2,
        callId: "call_a",
        name: RecruiterChatToolName.ListCommits,
        args: { cursor: null, limit: null },
      }),
    );

    expect(textAt(called, 1).status).toBe(AssessmentChatMessageStatus.Completed);
    expect(called.isTurnActive).toBe(true);
  });

  test("interleaves prose, tool and prose segments in ordinal order", () => {
    const frames: AssessmentChatServerFrame[] = [
      {
        v: V,
        seq: 1,
        kind: RecruiterChatServerFrameKind.Delta,
        ordinal: 1,
        text: "Checking commits.",
      },
      {
        v: V,
        seq: 2,
        kind: RecruiterChatServerFrameKind.ToolCall,
        ordinal: 2,
        callId: "call_a",
        name: RecruiterChatToolName.ListCommits,
        args: { cursor: null, limit: null },
      },
      {
        v: V,
        seq: 3,
        kind: RecruiterChatServerFrameKind.ToolResult,
        ordinal: 2,
        callId: "call_a",
        name: RecruiterChatToolName.ListCommits,
        result: "[]",
        truncated: false,
      },
      {
        v: V,
        seq: 4,
        kind: RecruiterChatServerFrameKind.SegmentStarted,
        ordinal: 3,
      },
      {
        v: V,
        seq: 5,
        kind: RecruiterChatServerFrameKind.Delta,
        ordinal: 3,
        text: "They made no commits.",
      },
    ];
    const streaming = frames.reduce(
      (state, frame) => reduceAssessmentChat(state, serverFrame(frame)),
      EMPTY_ASSESSMENT_CHAT_STATE,
    );

    expect(streaming.messages.map((message) => message.kind)).toEqual([
      AssessmentChatMessagePayloadKind.Text,
      AssessmentChatMessagePayloadKind.Tool,
      AssessmentChatMessagePayloadKind.Text,
    ]);
    expect(textAt(streaming, 1).status).toBe(AssessmentChatMessageStatus.Completed);
    expect(textAt(streaming, 3).status).toBe(AssessmentChatMessageStatus.Streaming);
    expect(textAt(streaming, 3).text).toBe("They made no commits.");

    const done = reduceAssessmentChat(
      streaming,
      serverFrame({
        v: V,
        seq: 6,
        kind: RecruiterChatServerFrameKind.Done,
        ordinal: 3,
        modelId: "stealth/space-bunny-alpha",
        promptTokens: 10,
        completionTokens: 20,
      }),
    );

    expect(textAt(done, 3).status).toBe(AssessmentChatMessageStatus.Completed);
    expect(done.isTurnActive).toBe(false);
  });

  test("a segment_started frame settles earlier segments and opens an empty row", () => {
    const first = reduceAssessmentChat(
      EMPTY_ASSESSMENT_CHAT_STATE,
      serverFrame({
        v: V,
        seq: 1,
        kind: RecruiterChatServerFrameKind.ReasoningDelta,
        ordinal: 1,
        text: "thinking",
      }),
    );
    const started = reduceAssessmentChat(
      first,
      serverFrame({
        v: V,
        seq: 2,
        kind: RecruiterChatServerFrameKind.SegmentStarted,
        ordinal: 3,
      }),
    );

    expect(textAt(started, 1).status).toBe(AssessmentChatMessageStatus.Completed);
    expect(textAt(started, 1).reasoning).toBe("thinking");
    const opened = textAt(started, 3);
    expect(opened.status).toBe(AssessmentChatMessageStatus.Streaming);
    expect(opened.text).toBe("");
    expect(opened.reasoning).toBe("");
  });

  test("a failed frame fails only the live segment and keeps earlier prose completed", () => {
    const frames: AssessmentChatServerFrame[] = [
      {
        v: V,
        seq: 1,
        kind: RecruiterChatServerFrameKind.Delta,
        ordinal: 1,
        text: "Checking commits.",
      },
      {
        v: V,
        seq: 2,
        kind: RecruiterChatServerFrameKind.SegmentStarted,
        ordinal: 3,
      },
      {
        v: V,
        seq: 3,
        kind: RecruiterChatServerFrameKind.Failed,
        ordinal: 3,
        message: "overloaded",
      },
    ];
    const failed = frames.reduce(
      (state, frame) => reduceAssessmentChat(state, serverFrame(frame)),
      EMPTY_ASSESSMENT_CHAT_STATE,
    );

    expect(textAt(failed, 1).status).toBe(AssessmentChatMessageStatus.Completed);
    expect(textAt(failed, 3).status).toBe(AssessmentChatMessageStatus.Failed);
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
            reasoning: "",
          },
          {
            kind: AssessmentChatMessagePayloadKind.Text,
            ordinal: 0,
            role: AssessmentChatMessageRole.User,
            status: AssessmentChatMessageStatus.Completed,
            text: "question",
            reasoning: "",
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
