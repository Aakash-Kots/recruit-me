import { describe, expect, test } from "vitest";
import { COPILOT_PROTOCOL_VERSION } from "@/lib/constants/copilot";
import {
  CopilotActionDecision,
  CopilotActionKind,
  CopilotActionStatus,
  CopilotConnectionStatus,
  CopilotDispatchKind,
  CopilotEntityKind,
  CopilotMessagePayloadKind,
  CopilotMessageStatus,
  CopilotServerFrameKind,
  CopilotThreadAccess,
  CopilotToolName,
  CopilotTurnFailure,
} from "@/lib/enums/copilot";
import {
  EMPTY_COPILOT_STATE,
  reduceCopilot,
} from "@/lib/helpers/copilot/reduce-copilot";
import {
  type CopilotActionView,
  type CopilotEntity,
  type CopilotServerFrame,
  copilotServerFrameSchema,
} from "@/lib/schemas";
import type {
  CopilotDispatch,
  CopilotState,
  CopilotTextMessageView,
  CopilotToolMessageView,
  CopilotUserMessageView,
} from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const V = COPILOT_PROTOCOL_VERSION;

const OPTIMISTIC_SENT_AT = "2026-10-06T09:00:00.000Z";
const SERVER_SENT_AT = "2026-10-06T09:00:01.000Z";

const PINNED_ASSESSMENT: CopilotEntity = {
  kind: CopilotEntityKind.Assessment,
  id: "0b8a3c0e-7d4e-4f7a-9a51-2f1d3c4b5a69",
  label: "Priya S.",
  sublabel: "Payments",
};

const PENDING_NOTE: CopilotActionView = {
  id: "action_1",
  callId: "call_note",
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

const CONFIRMED_NOTE: CopilotActionView = {
  ...PENDING_NOTE,
  status: CopilotActionStatus.Confirmed,
  outcome: {
    kind: CopilotActionKind.AddRoleCandidateNote,
    roleCandidateId: "role_candidate_1",
    noteId: "note_1",
  },
  decidedAt: new Date("2026-09-26T10:05:00.000Z"),
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function serverFrame(frame: CopilotServerFrame): CopilotDispatch {
  return { kind: CopilotDispatchKind.ServerFrames, frames: [frame] };
}

function textAt(state: CopilotState, ordinal: number): CopilotTextMessageView {
  const row = state.messages.find((message) => message.ordinal === ordinal);
  if (row?.kind !== CopilotMessagePayloadKind.Text) {
    throw new Error(`expected a text row at ordinal ${ordinal}`);
  }
  return row;
}

function userAt(state: CopilotState, ordinal: number): CopilotUserMessageView {
  const row = state.messages.find((message) => message.ordinal === ordinal);
  if (row?.kind !== CopilotMessagePayloadKind.User) {
    throw new Error(`expected a user row at ordinal ${ordinal}`);
  }
  return row;
}

function toolAt(state: CopilotState, ordinal: number): CopilotToolMessageView {
  const row = state.messages.find((message) => message.ordinal === ordinal);
  if (row?.kind !== CopilotMessagePayloadKind.Tool) {
    throw new Error(`expected a tool row at ordinal ${ordinal}`);
  }
  return row;
}

/** A thread holding one proposal row, settled at seq 3, with a confirm in flight. */
function proposedAndDeciding(): CopilotState {
  const frames: CopilotServerFrame[] = [
    {
      v: V,
      seq: 1,
      kind: CopilotServerFrameKind.ToolCall,
      ordinal: 2,
      callId: "call_note",
      name: CopilotToolName.AddRoleCandidateNote,
      args: {
        roleCandidateId: "role_candidate_1",
        body: "Strong on systems design.",
      },
    },
    {
      v: V,
      seq: 2,
      kind: CopilotServerFrameKind.ToolResult,
      ordinal: 2,
      callId: "call_note",
      name: CopilotToolName.AddRoleCandidateNote,
      result: "{}",
      truncated: false,
      isError: false,
    },
    {
      v: V,
      seq: 3,
      kind: CopilotServerFrameKind.ActionProposed,
      ordinal: 2,
      callId: "call_note",
      action: PENDING_NOTE,
    },
  ];
  const proposed = frames.reduce(
    (state, frame) => reduceCopilot(state, serverFrame(frame)),
    EMPTY_COPILOT_STATE,
  );
  return reduceCopilot(proposed, {
    kind: CopilotDispatchKind.ActionDecisionSent,
    actionId: PENDING_NOTE.id,
    decision: CopilotActionDecision.Confirm,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("reduceCopilot", () => {
  test("appends an optimistic user row at the next ordinal and arms the turn", () => {
    const next = reduceCopilot(EMPTY_COPILOT_STATE, {
      kind: CopilotDispatchKind.UserMessageSent,
      sentAt: OPTIMISTIC_SENT_AT,
      text: "what did they build first?",
      focus: [PINNED_ASSESSMENT],
    });

    const row = userAt(next, 0);
    expect(row.status).toBe(CopilotMessageStatus.Streaming);
    expect(row.text).toBe("what did they build first?");
    expect(row.focus).toEqual([PINNED_ASSESSMENT]);
    expect(row.sentAt).toBe(OPTIMISTIC_SENT_AT);
    expect(next.isTurnActive).toBe(true);
  });

  test("user_accepted swaps the optimistic row for the server's at its ordinal", () => {
    const optimistic = reduceCopilot(EMPTY_COPILOT_STATE, {
      kind: CopilotDispatchKind.UserMessageSent,
      sentAt: OPTIMISTIC_SENT_AT,
      text: "summarise this",
      focus: [PINNED_ASSESSMENT, { ...PINNED_ASSESSMENT, id: "foreign" }],
    });
    const accepted = reduceCopilot(
      optimistic,
      serverFrame({
        v: V,
        seq: 1,
        kind: CopilotServerFrameKind.UserAccepted,
        sentAt: SERVER_SENT_AT,
        ordinal: 4,
        text: "summarise this",
        focus: [PINNED_ASSESSMENT],
      }),
    );

    expect(accepted.messages).toHaveLength(1);
    const row = userAt(accepted, 4);
    expect(row.status).toBe(CopilotMessageStatus.Completed);
    expect(row.focus).toEqual([PINNED_ASSESSMENT]);
    expect(row.sentAt).toBe(SERVER_SENT_AT);
    expect(accepted.isTurnActive).toBe(true);
  });

  test("user_accepted inserts the prompt for a tab that never sent it", () => {
    const answered = reduceCopilot(
      EMPTY_COPILOT_STATE,
      serverFrame({
        v: V,
        seq: 1,
        kind: CopilotServerFrameKind.Delta,
        ordinal: 1,
        text: "earlier answer",
      }),
    );
    const accepted = reduceCopilot(
      answered,
      serverFrame({
        v: V,
        seq: 2,
        kind: CopilotServerFrameKind.UserAccepted,
        sentAt: SERVER_SENT_AT,
        ordinal: 2,
        text: "a second question",
        focus: [],
      }),
    );

    expect(userAt(accepted, 2).text).toBe("a second question");
    expect(textAt(accepted, 1).text).toBe("earlier answer");
    expect(accepted.messages).toHaveLength(2);
  });

  test("accumulates delta text into one streaming assistant row", () => {
    const first = reduceCopilot(
      EMPTY_COPILOT_STATE,
      serverFrame({
        v: V,
        seq: 1,
        kind: CopilotServerFrameKind.Delta,
        ordinal: 1,
        text: "They ",
      }),
    );
    const second = reduceCopilot(
      first,
      serverFrame({
        v: V,
        seq: 2,
        kind: CopilotServerFrameKind.Delta,
        ordinal: 1,
        text: "started with tests.",
      }),
    );

    const row = textAt(second, 1);
    expect(row.text).toBe("They started with tests.");
    expect(row.status).toBe(CopilotMessageStatus.Streaming);
    expect(second.lastSeq).toBe(2);
  });

  test("ignores a replayed frame at or below the last folded seq", () => {
    const first = reduceCopilot(
      EMPTY_COPILOT_STATE,
      serverFrame({
        v: V,
        seq: 5,
        kind: CopilotServerFrameKind.Delta,
        ordinal: 1,
        text: "answer",
      }),
    );
    const replayed = reduceCopilot(
      first,
      serverFrame({
        v: V,
        seq: 5,
        kind: CopilotServerFrameKind.Delta,
        ordinal: 1,
        text: "answer",
      }),
    );

    expect(textAt(replayed, 1).text).toBe("answer");
  });

  test("fills a tool card's result when the tool_result frame arrives", () => {
    const called = reduceCopilot(
      EMPTY_COPILOT_STATE,
      serverFrame({
        v: V,
        seq: 1,
        kind: CopilotServerFrameKind.ToolCall,
        ordinal: 2,
        callId: "call_a",
        name: CopilotToolName.ListCommits,
        args: { cursor: null, limit: null },
      }),
    );
    expect(toolAt(called, 2).result).toBeNull();
    expect(toolAt(called, 2).status).toBe(CopilotMessageStatus.Streaming);

    const resulted = reduceCopilot(
      called,
      serverFrame({
        v: V,
        seq: 2,
        kind: CopilotServerFrameKind.ToolResult,
        ordinal: 2,
        callId: "call_a",
        name: CopilotToolName.ListCommits,
        result: "[]",
        truncated: false,
        isError: false,
      }),
    );

    expect(toolAt(resulted, 2).result).toBe("[]");
    expect(toolAt(resulted, 2).status).toBe(CopilotMessageStatus.Completed);
    expect(toolAt(resulted, 2).isError).toBe(false);
  });

  test("folds an error result onto the tool card", () => {
    const frames: CopilotServerFrame[] = [
      {
        v: V,
        seq: 1,
        kind: CopilotServerFrameKind.ToolCall,
        ordinal: 2,
        callId: "call_a",
        name: CopilotToolName.ListCommits,
        args: { cursor: "zzz", limit: null },
      },
      {
        v: V,
        seq: 2,
        kind: CopilotServerFrameKind.ToolResult,
        ordinal: 2,
        callId: "call_a",
        name: CopilotToolName.ListCommits,
        result: '{"error":{"code":"NOT_FOUND","message":"No such cursor"}}',
        truncated: false,
        isError: true,
      },
    ];
    const resulted = frames.reduce(
      (state, frame) => reduceCopilot(state, serverFrame(frame)),
      EMPTY_COPILOT_STATE,
    );

    const row = toolAt(resulted, 2);
    expect(row.isError).toBe(true);
    expect(row.status).toBe(CopilotMessageStatus.Completed);
    expect(row.args).toEqual({ cursor: "zzz", limit: null });
  });

  test.each<CopilotServerFrame>([
    {
      v: V,
      seq: 2,
      kind: CopilotServerFrameKind.Failed,
      ordinal: 3,
      message: "overloaded",
      reason: CopilotTurnFailure.Errored,
    },
    { v: V, seq: 2, kind: CopilotServerFrameKind.Canceled, ordinal: 3 },
  ])(
    "a $kind frame fails a tool card still waiting on its result",
    (endFrame) => {
      const called = reduceCopilot(
        EMPTY_COPILOT_STATE,
        serverFrame({
          v: V,
          seq: 1,
          kind: CopilotServerFrameKind.ToolCall,
          ordinal: 2,
          callId: "call_a",
          name: CopilotToolName.ListCommits,
          args: {},
        }),
      );
      const ended = reduceCopilot(called, serverFrame(endFrame));

      expect(toolAt(ended, 2).status).toBe(CopilotMessageStatus.Failed);
      expect(toolAt(ended, 2).result).toBeNull();
    },
  );

  test("a turn timeout fails a tool card still waiting on its result", () => {
    const called = reduceCopilot(
      reduceCopilot(EMPTY_COPILOT_STATE, {
        kind: CopilotDispatchKind.UserMessageSent,
        sentAt: OPTIMISTIC_SENT_AT,
        text: "list commits",
        focus: [],
      }),
      serverFrame({
        v: V,
        seq: 1,
        kind: CopilotServerFrameKind.ToolCall,
        ordinal: 1,
        callId: "call_a",
        name: CopilotToolName.ListCommits,
        args: {},
      }),
    );
    const timedOut = reduceCopilot(called, {
      kind: CopilotDispatchKind.TurnTimedOut,
    });

    expect(toolAt(timedOut, 1).status).toBe(CopilotMessageStatus.Failed);
  });

  test("marks the assistant row completed and stands the turn down on done", () => {
    const streaming = reduceCopilot(
      EMPTY_COPILOT_STATE,
      serverFrame({
        v: V,
        seq: 1,
        kind: CopilotServerFrameKind.Delta,
        ordinal: 1,
        text: "done answer",
      }),
    );
    const done = reduceCopilot(
      streaming,
      serverFrame({
        v: V,
        seq: 2,
        kind: CopilotServerFrameKind.Done,
        ordinal: 1,
        modelId: "moonshotai/kimi-k2-thinking",
        promptTokens: 10,
        completionTokens: 20,
        durationMs: 1200,
      }),
    );

    expect(textAt(done, 1).status).toBe(CopilotMessageStatus.Completed);
    expect(textAt(done, 1).durationMs).toBe(1200);
    expect(done.isTurnActive).toBe(false);
  });

  test("done stamps its duration on a final round that streamed no text", () => {
    const called = reduceCopilot(
      EMPTY_COPILOT_STATE,
      serverFrame({
        v: V,
        seq: 1,
        kind: CopilotServerFrameKind.ToolCall,
        ordinal: 1,
        callId: "call_a",
        name: CopilotToolName.ListCommits,
        args: { cursor: null, limit: null },
      }),
    );
    const done = reduceCopilot(
      called,
      serverFrame({
        v: V,
        seq: 2,
        kind: CopilotServerFrameKind.Done,
        ordinal: 2,
        modelId: "moonshotai/kimi-k2-thinking",
        promptTokens: 10,
        completionTokens: 20,
        durationMs: 4200,
      }),
    );

    expect(textAt(done, 2)).toMatchObject({
      status: CopilotMessageStatus.Completed,
      text: "",
      durationMs: 4200,
    });
  });

  test("fails the row with the failed frame's reason", () => {
    const failed = reduceCopilot(
      EMPTY_COPILOT_STATE,
      serverFrame({
        v: V,
        seq: 1,
        kind: CopilotServerFrameKind.Failed,
        ordinal: 1,
        message: "user rate limited",
        reason: CopilotTurnFailure.UserRateLimited,
      }),
    );

    expect(textAt(failed, 1)).toMatchObject({
      status: CopilotMessageStatus.Failed,
      failure: CopilotTurnFailure.UserRateLimited,
    });
    expect(failed.isTurnActive).toBe(false);
  });

  test("a canceled frame fails the streaming row as stopped", () => {
    const frames: CopilotServerFrame[] = [
      {
        v: V,
        seq: 1,
        kind: CopilotServerFrameKind.Delta,
        ordinal: 1,
        text: "Sum",
      },
      { v: V, seq: 2, kind: CopilotServerFrameKind.Canceled, ordinal: 1 },
    ];
    const canceled = frames.reduce(
      (state, frame) => reduceCopilot(state, serverFrame(frame)),
      EMPTY_COPILOT_STATE,
    );

    expect(textAt(canceled, 1)).toMatchObject({
      status: CopilotMessageStatus.Failed,
      text: "Sum",
      failure: CopilotTurnFailure.Canceled,
    });
  });

  test("a turn timeout fails the streaming row as errored", () => {
    const streaming = reduceCopilot(
      EMPTY_COPILOT_STATE,
      serverFrame({
        v: V,
        seq: 1,
        kind: CopilotServerFrameKind.Delta,
        ordinal: 1,
        text: "Sum",
      }),
    );
    const timedOut = reduceCopilot(streaming, {
      kind: CopilotDispatchKind.TurnTimedOut,
    });

    expect(textAt(timedOut, 1).failure).toBe(CopilotTurnFailure.Errored);
  });

  test("a failed frame from a server without reasons parses as errored", () => {
    const frame = copilotServerFrameSchema.parse({
      v: V,
      seq: 1,
      kind: CopilotServerFrameKind.Failed,
      ordinal: 1,
      message: "overloaded",
    });

    expect(frame).toMatchObject({ reason: CopilotTurnFailure.Errored });
  });

  test("reasoning opens the round's row but never grows the message list", () => {
    const thought = reduceCopilot(
      EMPTY_COPILOT_STATE,
      serverFrame({
        v: V,
        seq: 1,
        kind: CopilotServerFrameKind.ReasoningDelta,
        ordinal: 1,
        text: "Check the ",
      }),
    );
    const moreThought = reduceCopilot(
      thought,
      serverFrame({
        v: V,
        seq: 2,
        kind: CopilotServerFrameKind.ReasoningDelta,
        ordinal: 1,
        text: "commits first.",
      }),
    );
    const answered = reduceCopilot(
      moreThought,
      serverFrame({
        v: V,
        seq: 3,
        kind: CopilotServerFrameKind.Delta,
        ordinal: 1,
        text: "Looking at commits.",
      }),
    );

    expect(textAt(thought, 1).status).toBe(CopilotMessageStatus.Streaming);
    expect(moreThought.messages).toBe(thought.messages);
    expect(moreThought.lastSeq).toBe(2);
    const row = textAt(answered, 1);
    expect(row.text).toBe("Looking at commits.");
    expect(row.status).toBe(CopilotMessageStatus.Streaming);
  });

  test("folding frames in one batch equals folding them one at a time", () => {
    const frames: CopilotServerFrame[] = [
      {
        v: V,
        seq: 1,
        kind: CopilotServerFrameKind.UserAccepted,
        sentAt: SERVER_SENT_AT,
        ordinal: 0,
        text: "Who is strongest?",
        focus: [],
      },
      {
        v: V,
        seq: 2,
        kind: CopilotServerFrameKind.Delta,
        ordinal: 1,
        text: "Priya ",
      },
      {
        v: V,
        seq: 3,
        kind: CopilotServerFrameKind.ReasoningDelta,
        ordinal: 1,
        text: "hmm",
      },
      {
        v: V,
        seq: 4,
        kind: CopilotServerFrameKind.Delta,
        ordinal: 1,
        text: "leads.",
      },
    ];

    const batched = reduceCopilot(EMPTY_COPILOT_STATE, {
      kind: CopilotDispatchKind.ServerFrames,
      frames,
    });
    const oneByOne = frames.reduce(
      (state, frame) => reduceCopilot(state, serverFrame(frame)),
      EMPTY_COPILOT_STATE,
    );

    expect(batched).toEqual(oneByOne);
    expect(textAt(batched, 1).text).toBe("Priya leads.");
    expect(batched.lastSeq).toBe(4);
  });

  test("a delta on an existing row keeps every other row's reference", () => {
    const opened = reduceCopilot(EMPTY_COPILOT_STATE, {
      kind: CopilotDispatchKind.ServerFrames,
      frames: [
        {
          v: V,
          seq: 1,
          kind: CopilotServerFrameKind.UserAccepted,
          sentAt: SERVER_SENT_AT,
          ordinal: 0,
          text: "Who is strongest?",
          focus: [],
        },
        {
          v: V,
          seq: 2,
          kind: CopilotServerFrameKind.Delta,
          ordinal: 1,
          text: "Priya",
        },
      ],
    });
    const grown = reduceCopilot(
      opened,
      serverFrame({
        v: V,
        seq: 3,
        kind: CopilotServerFrameKind.Delta,
        ordinal: 1,
        text: " leads.",
      }),
    );

    expect(userAt(grown, 0)).toBe(userAt(opened, 0));
    expect(textAt(grown, 1).text).toBe("Priya leads.");
  });

  test("settles a round's segment once its tool call arrives", () => {
    const narrated = reduceCopilot(
      EMPTY_COPILOT_STATE,
      serverFrame({
        v: V,
        seq: 1,
        kind: CopilotServerFrameKind.Delta,
        ordinal: 1,
        text: "Checking commits.",
      }),
    );
    const called = reduceCopilot(
      narrated,
      serverFrame({
        v: V,
        seq: 2,
        kind: CopilotServerFrameKind.ToolCall,
        ordinal: 2,
        callId: "call_a",
        name: CopilotToolName.ListCommits,
        args: { cursor: null, limit: null },
      }),
    );

    expect(textAt(called, 1).status).toBe(CopilotMessageStatus.Completed);
    expect(called.isTurnActive).toBe(true);
  });

  test("interleaves prose, tool and prose segments in ordinal order", () => {
    const frames: CopilotServerFrame[] = [
      {
        v: V,
        seq: 1,
        kind: CopilotServerFrameKind.Delta,
        ordinal: 1,
        text: "Checking commits.",
      },
      {
        v: V,
        seq: 2,
        kind: CopilotServerFrameKind.ToolCall,
        ordinal: 2,
        callId: "call_a",
        name: CopilotToolName.ListCommits,
        args: { cursor: null, limit: null },
      },
      {
        v: V,
        seq: 3,
        kind: CopilotServerFrameKind.ToolResult,
        ordinal: 2,
        callId: "call_a",
        name: CopilotToolName.ListCommits,
        result: "[]",
        truncated: false,
        isError: false,
      },
      {
        v: V,
        seq: 4,
        kind: CopilotServerFrameKind.SegmentStarted,
        ordinal: 3,
      },
      {
        v: V,
        seq: 5,
        kind: CopilotServerFrameKind.Delta,
        ordinal: 3,
        text: "They made no commits.",
      },
    ];
    const streaming = frames.reduce(
      (state, frame) => reduceCopilot(state, serverFrame(frame)),
      EMPTY_COPILOT_STATE,
    );

    expect(streaming.messages.map((message) => message.kind)).toEqual([
      CopilotMessagePayloadKind.Text,
      CopilotMessagePayloadKind.Tool,
      CopilotMessagePayloadKind.Text,
    ]);
    expect(textAt(streaming, 1).status).toBe(CopilotMessageStatus.Completed);
    expect(textAt(streaming, 3).status).toBe(CopilotMessageStatus.Streaming);
    expect(textAt(streaming, 3).text).toBe("They made no commits.");

    const done = reduceCopilot(
      streaming,
      serverFrame({
        v: V,
        seq: 6,
        kind: CopilotServerFrameKind.Done,
        ordinal: 3,
        modelId: "stealth/space-bunny-alpha",
        promptTokens: 10,
        completionTokens: 20,
        durationMs: 1200,
      }),
    );

    expect(textAt(done, 3).status).toBe(CopilotMessageStatus.Completed);
    expect(done.isTurnActive).toBe(false);
  });

  test("a segment_started frame settles earlier segments and opens an empty row", () => {
    const first = reduceCopilot(
      EMPTY_COPILOT_STATE,
      serverFrame({
        v: V,
        seq: 1,
        kind: CopilotServerFrameKind.ReasoningDelta,
        ordinal: 1,
        text: "thinking",
      }),
    );
    const started = reduceCopilot(
      first,
      serverFrame({
        v: V,
        seq: 2,
        kind: CopilotServerFrameKind.SegmentStarted,
        ordinal: 3,
      }),
    );

    expect(textAt(started, 1).status).toBe(CopilotMessageStatus.Completed);
    const opened = textAt(started, 3);
    expect(opened.status).toBe(CopilotMessageStatus.Streaming);
    expect(opened.text).toBe("");
  });

  test("a failed frame fails only the live segment and keeps earlier prose completed", () => {
    const frames: CopilotServerFrame[] = [
      {
        v: V,
        seq: 1,
        kind: CopilotServerFrameKind.Delta,
        ordinal: 1,
        text: "Checking commits.",
      },
      {
        v: V,
        seq: 2,
        kind: CopilotServerFrameKind.SegmentStarted,
        ordinal: 3,
      },
      {
        v: V,
        seq: 3,
        kind: CopilotServerFrameKind.Failed,
        ordinal: 3,
        message: "overloaded",
        reason: CopilotTurnFailure.Errored,
      },
    ];
    const failed = frames.reduce(
      (state, frame) => reduceCopilot(state, serverFrame(frame)),
      EMPTY_COPILOT_STATE,
    );

    expect(textAt(failed, 1).status).toBe(CopilotMessageStatus.Completed);
    expect(textAt(failed, 3).status).toBe(CopilotMessageStatus.Failed);
    expect(failed.isTurnActive).toBe(false);
  });

  test("loads history sorted by ordinal and keeps the connection status", () => {
    const connected: CopilotState = {
      ...EMPTY_COPILOT_STATE,
      connection: CopilotConnectionStatus.Open,
    };
    const loaded = reduceCopilot(connected, {
      kind: CopilotDispatchKind.ThreadLoaded,
      thread: {
        threadId: "thread_1",
        title: "First question",
        createdAt: new Date("2026-09-24T09:00:00.000Z"),
        access: CopilotThreadAccess.Author,
        authorName: "Sam",
        messages: [
          {
            kind: CopilotMessagePayloadKind.Text,
            ordinal: 1,
            status: CopilotMessageStatus.Completed,
            text: "answer",
            durationMs: null,
            failure: null,
          },
          {
            kind: CopilotMessagePayloadKind.User,
            sentAt: SERVER_SENT_AT,
            ordinal: 0,
            status: CopilotMessageStatus.Completed,
            text: "question",
            focus: [],
          },
        ],
      },
    });

    expect(loaded.threadId).toBe("thread_1");
    expect(loaded.messages.map((message) => message.ordinal)).toEqual([0, 1]);
    expect(userAt(loaded, 0).sentAt).toBe(SERVER_SENT_AT);
    expect(loaded.connection).toBe(CopilotConnectionStatus.Open);
    expect(loaded.isTurnActive).toBe(false);
  });

  test("a closed connection fails the optimistic prompt and records why", () => {
    const optimistic = reduceCopilot(
      {
        ...EMPTY_COPILOT_STATE,
        connection: CopilotConnectionStatus.Connecting,
      },
      {
        kind: CopilotDispatchKind.UserMessageSent,
        sentAt: OPTIMISTIC_SENT_AT,
        text: "hello",
        focus: [],
      },
    );
    const closed = reduceCopilot(optimistic, {
      kind: CopilotDispatchKind.ConnectionClosed,
      closure: { reason: "gone", canReconnect: false },
    });

    expect(userAt(closed, 0).status).toBe(CopilotMessageStatus.Failed);
    expect(closed.connection).toBe(CopilotConnectionStatus.Closed);
    expect(closed.closure).toEqual({ reason: "gone", canReconnect: false });
    expect(closed.isTurnActive).toBe(false);
  });

  test("a new connection or a reload clears the closure", () => {
    const closed: CopilotState = {
      ...EMPTY_COPILOT_STATE,
      connection: CopilotConnectionStatus.Closed,
      closure: { reason: "lost", canReconnect: true },
    };
    const reopened = reduceCopilot(closed, {
      kind: CopilotDispatchKind.ConnectionChanged,
      connection: CopilotConnectionStatus.Connecting,
    });
    const reloaded = reduceCopilot(closed, {
      kind: CopilotDispatchKind.ThreadLoaded,
      thread: {
        threadId: "thread_1",
        title: "t",
        createdAt: new Date("2026-09-24T09:00:00.000Z"),
        access: CopilotThreadAccess.Reader,
        authorName: null,
        messages: [],
      },
    });

    expect(reopened.closure).toBeNull();
    expect(reloaded.closure).toBeNull();
  });

  test("action_proposed attaches the action to its tool row", () => {
    const deciding = proposedAndDeciding();

    expect(toolAt(deciding, 2).action).toEqual(PENDING_NOTE);
    expect(deciding.lastSeq).toBe(3);
    expect(deciding.actionDecisions).toEqual({
      [PENDING_NOTE.id]: CopilotActionDecision.Confirm,
    });
  });

  test("action_updated replaces the action and settles its decision whatever its seq", () => {
    const updated = reduceCopilot(
      proposedAndDeciding(),
      serverFrame({
        v: V,
        seq: 1,
        kind: CopilotServerFrameKind.ActionUpdated,
        action: CONFIRMED_NOTE,
      }),
    );

    expect(toolAt(updated, 2).action).toEqual(CONFIRMED_NOTE);
    expect(updated.actionDecisions).toEqual({});
    expect(updated.lastSeq).toBe(3);
  });

  test("action_decision_failed settles the decision and leaves the action pending", () => {
    const refused = reduceCopilot(
      proposedAndDeciding(),
      serverFrame({
        v: V,
        seq: 3,
        kind: CopilotServerFrameKind.ActionDecisionFailed,
        actionId: PENDING_NOTE.id,
        message: "You can only view this conversation.",
      }),
    );

    expect(toolAt(refused, 2).action).toEqual(PENDING_NOTE);
    expect(refused.actionDecisions).toEqual({});
  });

  test("a closed connection or a reload drops every decision in flight", () => {
    const deciding = proposedAndDeciding();
    const closed = reduceCopilot(deciding, {
      kind: CopilotDispatchKind.ConnectionClosed,
      closure: { reason: "lost", canReconnect: true },
    });
    const reloaded = reduceCopilot(deciding, {
      kind: CopilotDispatchKind.ThreadLoaded,
      thread: {
        threadId: "thread_1",
        title: "t",
        createdAt: new Date("2026-09-24T09:00:00.000Z"),
        access: CopilotThreadAccess.Author,
        authorName: "Sam",
        messages: [],
      },
    });

    expect(closed.actionDecisions).toEqual({});
    expect(reloaded.actionDecisions).toEqual({});
  });
});

describe("reduceCopilot entity link targets", () => {
  const ROLE_READ: CopilotToolMessageView = {
    kind: CopilotMessagePayloadKind.Tool,
    ordinal: 1,
    status: CopilotMessageStatus.Completed,
    callId: "call_roles",
    name: CopilotToolName.ListRoles,
    args: {},
    result: JSON.stringify([{ roleId: "role_1", name: "Backend" }]),
    truncated: false,
    isError: false,
    action: null,
  };

  function loadThread(
    threadId: string,
    messages: CopilotToolMessageView[],
  ): CopilotState {
    return reduceCopilot(EMPTY_COPILOT_STATE, {
      kind: CopilotDispatchKind.ThreadLoaded,
      thread: {
        threadId,
        title: "t",
        createdAt: new Date("2026-09-24T09:00:00.000Z"),
        access: CopilotThreadAccess.Author,
        authorName: "Sam",
        messages,
      },
    });
  }

  test("a loaded thread seeds the targets its reads named", () => {
    expect([
      ...loadThread("thread_1", [ROLE_READ]).entityTargets.keys(),
    ]).toEqual(["role:role_1"]);
  });

  test("a tool result adds the records it names", () => {
    const called = reduceCopilot(
      loadThread("thread_1", [ROLE_READ]),
      serverFrame({
        v: V,
        seq: 1,
        kind: CopilotServerFrameKind.ToolCall,
        ordinal: 2,
        callId: "call_candidate",
        name: CopilotToolName.GetCandidate,
        args: { candidateProfileId: "prof_1" },
      }),
    );
    const returned = reduceCopilot(
      called,
      serverFrame({
        v: V,
        seq: 2,
        kind: CopilotServerFrameKind.ToolResult,
        ordinal: 2,
        callId: "call_candidate",
        name: CopilotToolName.GetCandidate,
        result: JSON.stringify({ candidateProfileId: "prof_1", name: "Priya" }),
        truncated: false,
        isError: false,
      }),
    );

    expect(called.entityTargets.has("candidate:prof_1")).toBe(false);
    expect([...returned.entityTargets.keys()]).toEqual([
      "role:role_1",
      "candidate:prof_1",
    ]);
  });

  test("a streamed delta keeps the same targets map", () => {
    const loaded = loadThread("thread_1", [ROLE_READ]);
    const streamed = reduceCopilot(
      loaded,
      serverFrame({
        v: V,
        seq: 1,
        kind: CopilotServerFrameKind.Delta,
        ordinal: 2,
        text: "[Backend](R:role_1) is open.",
      }),
    );

    expect(streamed.entityTargets).toBe(loaded.entityTargets);
  });

  test("loading another thread replaces the previous thread's targets", () => {
    const first = loadThread("thread_1", [ROLE_READ]);
    const second = reduceCopilot(first, {
      kind: CopilotDispatchKind.ThreadLoaded,
      thread: {
        threadId: "thread_2",
        title: "t",
        createdAt: new Date("2026-09-24T09:00:00.000Z"),
        access: CopilotThreadAccess.Author,
        authorName: "Sam",
        messages: [],
      },
    });

    expect(second.entityTargets.size).toBe(0);
  });
});
