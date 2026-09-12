import { describe, expect, test } from "vitest";
import { WORKBENCH_PROTOCOL_VERSION } from "@/lib/constants/workbench";
import {
  AgentHistoryStatus,
  AgentMessageKind,
  AgentMessageRole,
  AgentProviderKind,
  AgentServerFrameKind,
  AgentSessionDispatchKind,
  AgentSessionStatus,
  AgentStreamEventKind,
  AgentSystemNoteViewKind,
  AgentTranscriptEntryKind,
  AgentTurnErrorKind,
  AgentTurnOutcome,
  ControlServerFrameKind,
  ToolUseStatus,
  WorkbenchChannel,
  WorkbenchToolKind,
} from "@/lib/enums/workbench";
import { reduceAgentSessions } from "@/lib/helpers/workbench/reduce-agent-sessions";
import type { WorkbenchServerFrame } from "@/lib/schemas";
import type {
  AgentSessionDispatch,
  AgentSessionView,
  AgentSessionsView,
  AgentTranscriptRow,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SESSION_ID = "as_1";

const EMPTY_VIEW: AgentSessionsView = {
  sessions: {},
  nextPendingSessionIndex: 0,
};

const SESSION: AgentSessionView = {
  id: SESSION_ID,
  worktreeId: "wt_main",
  provider: AgentProviderKind.ClaudeCode,
  providerSessionId: null,
  title: "New session",
  status: AgentSessionStatus.Idle,
  turnCount: 0,
  inputTokens: 0,
  outputTokens: 0,
  reportedCostNanoUsd: 0,
  lastMessageAt: null,
  closedAt: null,
  createdAt: new Date("2026-09-11T00:00:00.000Z"),
  updatedAt: new Date("2026-09-11T00:00:00.000Z"),
};

const HYDRATED_VIEW: AgentSessionsView = reduceAgentSessions(EMPTY_VIEW, {
  kind: AgentSessionDispatchKind.SessionsHydrated,
  sessions: [SESSION],
});

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toFrameAction(
  frame: Extract<WorkbenchServerFrame, { channel: WorkbenchChannel.Agent }>,
): AgentSessionDispatch {
  return { kind: AgentSessionDispatchKind.ServerFrame, frame };
}

function toDeltaAction(ordinal: number, text: string): AgentSessionDispatch {
  return toFrameAction({
    v: WORKBENCH_PROTOCOL_VERSION,
    channel: WorkbenchChannel.Agent,
    channelId: SESSION_ID,
    seq: 1,
    kind: AgentStreamEventKind.AssistantDelta,
    payload: { ordinal, text },
  });
}

function toToolUseAction(ordinal: number, toolUseId: string): AgentSessionDispatch {
  return toFrameAction({
    v: WORKBENCH_PROTOCOL_VERSION,
    channel: WorkbenchChannel.Agent,
    channelId: SESSION_ID,
    seq: 2,
    kind: AgentStreamEventKind.ToolUse,
    payload: {
      ordinal,
      toolUseId,
      toolName: "Bash",
      toolKind: WorkbenchToolKind.Bash,
      detail: {
        toolKind: WorkbenchToolKind.Bash,
        command: "ls",
        description: null,
      },
    },
  });
}

function toTurnResultAction(
  ordinal: number,
  outcome: AgentTurnOutcome,
): AgentSessionDispatch {
  return toFrameAction({
    v: WORKBENCH_PROTOCOL_VERSION,
    channel: WorkbenchChannel.Agent,
    channelId: SESSION_ID,
    seq: 4,
    kind: AgentStreamEventKind.TurnResult,
    payload: {
      ordinal,
      outcome,
      errorKind: null,
      durationMs: 1200,
      msToFirstToken: 300,
      inputTokens: 10,
      outputTokens: 20,
      reportedCostNanoUsd: null,
      toolUseCount: 1,
      providerSessionId: null,
    },
  });
}

function toTranscriptRow(
  ordinal: number,
  role: AgentMessageRole,
  entry: AgentTranscriptRow["entry"],
): AgentTranscriptRow {
  return {
    ordinal,
    role,
    occurredAt: new Date("2026-09-11T00:00:00.000Z"),
    entry,
  };
}

function readSession(view: AgentSessionsView) {
  const session = view.sessions[SESSION_ID];
  if (session === undefined) throw new Error("session missing");

  return session;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("reduceAgentSessions hydration", () => {
  test("adds a loaded session as an empty chat", () => {
    expect(readSession(HYDRATED_VIEW).title).toBe("New session");
    expect(readSession(HYDRATED_VIEW).messages).toEqual([]);
  });

  test("never clobbers a session already on screen", () => {
    const withPrompt = reduceAgentSessions(HYDRATED_VIEW, {
      kind: AgentSessionDispatchKind.PromptSent,
      agentSessionId: SESSION_ID,
      requestId: "req_1",
      text: "hello",
    });

    expect(
      reduceAgentSessions(withPrompt, {
        kind: AgentSessionDispatchKind.SessionsHydrated,
        sessions: [SESSION],
      }),
    ).toBe(withPrompt);
  });
});

describe("reduceAgentSessions pending sessions", () => {
  test("mints pending ids from a counter rather than randomness", () => {
    const first = reduceAgentSessions(EMPTY_VIEW, {
      kind: AgentSessionDispatchKind.SessionCreated,
      worktreeId: "wt_main",
    });
    const second = reduceAgentSessions(first, {
      kind: AgentSessionDispatchKind.SessionCreated,
      worktreeId: "wt_main",
    });

    expect(Object.keys(second.sessions)).toEqual(["pending:0", "pending:1"]);
    expect(second.nextPendingSessionIndex).toBe(2);
  });

  test("rekeys a pending session in place, rewriting its message ids", () => {
    const created = reduceAgentSessions(EMPTY_VIEW, {
      kind: AgentSessionDispatchKind.SessionCreated,
      worktreeId: "wt_main",
    });
    const prompted = reduceAgentSessions(created, {
      kind: AgentSessionDispatchKind.PromptSent,
      agentSessionId: "pending:0",
      requestId: "req_1",
      text: "hello",
    });

    const rekeyed = reduceAgentSessions(prompted, {
      kind: AgentSessionDispatchKind.SessionRekeyed,
      pendingSessionId: "pending:0",
      session: SESSION,
    });

    expect(rekeyed.sessions["pending:0"]).toBeUndefined();
    expect(readSession(rekeyed).messages[0]?.id).toBe(`${SESSION_ID}:pending:req_1`);
    expect(readSession(rekeyed).title).toBe("hello");
  });
});

describe("reduceAgentSessions streaming", () => {
  test("accumulates deltas into the message at their ordinal", () => {
    const streamed = [
      toDeltaAction(1, "Look"),
      toDeltaAction(1, "ing at it"),
    ].reduce(reduceAgentSessions, HYDRATED_VIEW);

    expect(readSession(streamed).messages).toEqual([
      {
        kind: AgentMessageKind.AgentText,
        id: `${SESSION_ID}:1`,
        ordinal: 1,
        markdown: "Looking at it",
        isStreaming: true,
      },
    ]);
  });

  test("replaces the accumulated deltas with the final message", () => {
    const streamed = reduceAgentSessions(HYDRATED_VIEW, toDeltaAction(1, "Look"));
    const finished = reduceAgentSessions(
      streamed,
      toFrameAction({
        v: WORKBENCH_PROTOCOL_VERSION,
        channel: WorkbenchChannel.Agent,
        channelId: SESSION_ID,
        seq: 3,
        kind: AgentStreamEventKind.AssistantMessage,
        payload: { ordinal: 1, text: "Looking at it" },
      }),
    );

    expect(readSession(finished).messages).toEqual([
      {
        kind: AgentMessageKind.AgentText,
        id: `${SESSION_ID}:1`,
        ordinal: 1,
        markdown: "Looking at it",
        isStreaming: false,
      },
    ]);
  });

  test("returns the same view when a final message is replayed", () => {
    const finalMessage = toFrameAction({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Agent,
      channelId: SESSION_ID,
      seq: 3,
      kind: AgentStreamEventKind.AssistantMessage,
      payload: { ordinal: 1, text: "Looking at it" },
    });
    const settled = reduceAgentSessions(HYDRATED_VIEW, finalMessage);

    expect(reduceAgentSessions(settled, finalMessage)).toBe(settled);
  });

  test("returns the same view when a tool use is replayed", () => {
    const opened = reduceAgentSessions(HYDRATED_VIEW, toToolUseAction(2, "tu_1"));

    expect(reduceAgentSessions(opened, toToolUseAction(2, "tu_1"))).toBe(opened);
  });

  test("completes a tool card by its tool use id", () => {
    const opened = reduceAgentSessions(HYDRATED_VIEW, toToolUseAction(2, "tu_1"));
    const completed = reduceAgentSessions(
      opened,
      toFrameAction({
        v: WORKBENCH_PROTOCOL_VERSION,
        channel: WorkbenchChannel.Agent,
        channelId: SESSION_ID,
        seq: 3,
        kind: AgentStreamEventKind.ToolResult,
        payload: {
          ordinal: 3,
          toolUseId: "tu_1",
          isError: true,
          output: { text: "boom", omittedChars: 4 },
          durationMs: 40,
        },
      }),
    );

    const [card] = readSession(completed).messages;
    expect(card?.kind).toBe(AgentMessageKind.ToolUse);
    expect(card).toMatchObject({
      status: ToolUseStatus.Failed,
      output: { text: "boom", omittedChars: 4 },
      durationMs: 40,
    });
  });

  test("interrupts a still-running tool when the turn ends", () => {
    const opened = reduceAgentSessions(HYDRATED_VIEW, toToolUseAction(2, "tu_1"));
    const ended = reduceAgentSessions(
      opened,
      toTurnResultAction(3, AgentTurnOutcome.Interrupted),
    );
    const session = readSession(ended);

    expect(session.messages[0]).toMatchObject({
      status: ToolUseStatus.Interrupted,
    });
    expect(session.messages[1]).toEqual({
      kind: AgentMessageKind.SystemNote,
      id: `${SESSION_ID}:3`,
      ordinal: 3,
      note: { kind: AgentSystemNoteViewKind.TurnInterrupted },
    });
    expect(session.status).toBe(AgentSessionStatus.Interrupted);
    expect(session.hasUnseenActivity).toBe(true);
  });

  test("writes no note for a turn that simply completed", () => {
    const ended = reduceAgentSessions(
      HYDRATED_VIEW,
      toTurnResultAction(3, AgentTurnOutcome.Completed),
    );

    expect(readSession(ended).messages).toEqual([]);
    expect(readSession(ended).status).toBe(AgentSessionStatus.Idle);
  });
});

describe("reduceAgentSessions prompt round trip", () => {
  test("rekeys the pending prompt onto the ordinal it was accepted at", () => {
    const sent = reduceAgentSessions(HYDRATED_VIEW, {
      kind: AgentSessionDispatchKind.PromptSent,
      agentSessionId: SESSION_ID,
      requestId: "req_1",
      text: "read the README",
    });
    const accepted = reduceAgentSessions(
      sent,
      toFrameAction({
        v: WORKBENCH_PROTOCOL_VERSION,
        channel: WorkbenchChannel.Agent,
        channelId: SESSION_ID,
        seq: 1,
        kind: AgentServerFrameKind.PromptAccepted,
        payload: { ordinal: 0, text: "read the README", requestId: "req_1" },
      }),
    );

    expect(readSession(accepted).messages).toEqual([
      {
        kind: AgentMessageKind.UserPrompt,
        id: `${SESSION_ID}:0`,
        ordinal: 0,
        text: "read the README",
        isPending: false,
      },
    ]);
  });

  test("clears the draft and its metrics when a prompt is sent", () => {
    const typed = reduceAgentSessions(HYDRATED_VIEW, {
      kind: AgentSessionDispatchKind.DraftChanged,
      agentSessionId: SESSION_ID,
      text: "hello",
      at: 1_000,
    });
    const pasted = reduceAgentSessions(typed, {
      kind: AgentSessionDispatchKind.DraftPasted,
      agentSessionId: SESSION_ID,
      charCount: 12,
    });

    expect(readSession(pasted).draft).toEqual({
      text: "hello",
      composeStartedAt: 1_000,
      pastedCharCount: 12,
    });

    const sent = reduceAgentSessions(pasted, {
      kind: AgentSessionDispatchKind.PromptSent,
      agentSessionId: SESSION_ID,
      requestId: "req_1",
      text: "hello",
    });

    expect(readSession(sent).draft).toEqual({
      text: "",
      composeStartedAt: null,
      pastedCharCount: 0,
    });
    expect(readSession(sent).status).toBe(AgentSessionStatus.Running);
  });

  test("gives a refused prompt's text back to the draft", () => {
    const sent = reduceAgentSessions(HYDRATED_VIEW, {
      kind: AgentSessionDispatchKind.PromptSent,
      agentSessionId: SESSION_ID,
      requestId: "req_1",
      text: "read the README",
    });

    const refused = reduceAgentSessions(sent, {
      kind: AgentSessionDispatchKind.ServerFrame,
      frame: {
        v: WORKBENCH_PROTOCOL_VERSION,
        channel: WorkbenchChannel.Control,
        seq: 9,
        kind: ControlServerFrameKind.Error,
        payload: {
          requestId: "req_1",
          code: "WORKBENCH_NOT_DRIVER",
          message: "Another tab is driving this session.",
        },
      },
    });
    const session = readSession(refused);

    expect(session.messages).toEqual([]);
    expect(session.draft.text).toBe("read the README");
    expect(session.status).toBe(AgentSessionStatus.Idle);
    expect(session.lastError).toEqual({
      code: "WORKBENCH_NOT_DRIVER",
      message: "Another tab is driving this session.",
    });
  });
});

describe("reduceAgentSessions session state", () => {
  test("returns the same view when turn state repeats itself", () => {
    const turnState: AgentSessionDispatch = toFrameAction({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Agent,
      channelId: SESSION_ID,
      seq: 1,
      kind: AgentServerFrameKind.TurnState,
      payload: {
        status: AgentSessionStatus.Running,
        queuePosition: 2,
        turnStartedAt: "2026-09-11T00:00:00.000Z",
      },
    });
    const running = reduceAgentSessions(HYDRATED_VIEW, turnState);

    expect(readSession(running).queuePosition).toBe(2);
    expect(reduceAgentSessions(running, turnState)).toBe(running);
  });

  test("returns the same view when the driver seat has not moved", () => {
    const driverChanged: AgentSessionDispatch = toFrameAction({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Agent,
      channelId: SESSION_ID,
      seq: 1,
      kind: AgentServerFrameKind.DriverChanged,
      payload: { isDriver: true },
    });

    expect(reduceAgentSessions(HYDRATED_VIEW, driverChanged)).toBe(HYDRATED_VIEW);
  });

  test("demotes the session when another tab takes the seat", () => {
    const demoted = reduceAgentSessions(
      HYDRATED_VIEW,
      toFrameAction({
        v: WORKBENCH_PROTOCOL_VERSION,
        channel: WorkbenchChannel.Agent,
        channelId: SESSION_ID,
        seq: 1,
        kind: AgentServerFrameKind.DriverChanged,
        payload: { isDriver: false },
      }),
    );

    expect(readSession(demoted).isDriver).toBe(false);
  });

  test("bumps the replay generation only for its own agent channel", () => {
    const otherChannel = reduceAgentSessions(HYDRATED_VIEW, {
      kind: AgentSessionDispatchKind.ServerFrame,
      frame: {
        v: WORKBENCH_PROTOCOL_VERSION,
        channel: WorkbenchChannel.Control,
        seq: 1,
        kind: ControlServerFrameKind.ReplayGap,
        payload: { channel: WorkbenchChannel.Terminal, channelId: "wt_main" },
      },
    });
    expect(otherChannel).toBe(HYDRATED_VIEW);

    const gapped = reduceAgentSessions(HYDRATED_VIEW, {
      kind: AgentSessionDispatchKind.ServerFrame,
      frame: {
        v: WORKBENCH_PROTOCOL_VERSION,
        channel: WorkbenchChannel.Control,
        seq: 2,
        kind: ControlServerFrameKind.ReplayGap,
        payload: { channel: WorkbenchChannel.Agent, channelId: SESSION_ID },
      },
    });
    expect(readSession(gapped).replayGeneration).toBe(1);
  });

  test("clears the unseen dot once the session has been looked at", () => {
    const ended = reduceAgentSessions(
      HYDRATED_VIEW,
      toTurnResultAction(1, AgentTurnOutcome.Completed),
    );
    const viewed = reduceAgentSessions(ended, {
      kind: AgentSessionDispatchKind.SessionViewed,
      agentSessionId: SESSION_ID,
    });

    expect(readSession(viewed).hasUnseenActivity).toBe(false);
    expect(
      reduceAgentSessions(viewed, {
        kind: AgentSessionDispatchKind.SessionViewed,
        agentSessionId: SESSION_ID,
      }),
    ).toBe(viewed);
  });
});

describe("reduceAgentSessions history", () => {
  test("merges a page under the live frames without duplicating an ordinal", () => {
    const live = reduceAgentSessions(
      HYDRATED_VIEW,
      toFrameAction({
        v: WORKBENCH_PROTOCOL_VERSION,
        channel: WorkbenchChannel.Agent,
        channelId: SESSION_ID,
        seq: 1,
        kind: AgentStreamEventKind.AssistantMessage,
        payload: { ordinal: 2, text: "live text" },
      }),
    );

    const loaded = reduceAgentSessions(live, {
      kind: AgentSessionDispatchKind.HistoryLoaded,
      agentSessionId: SESSION_ID,
      page: {
        entries: [
          toTranscriptRow(2, AgentMessageRole.Assistant, {
            kind: AgentTranscriptEntryKind.AssistantText,
            text: "stale text",
            isPartial: false,
          }),
          toTranscriptRow(1, AgentMessageRole.User, {
            kind: AgentTranscriptEntryKind.UserPrompt,
            text: "read the README",
          }),
        ],
        nextBeforeOrdinal: null,
      },
    });
    const session = readSession(loaded);

    expect(session.messages.map((message) => message.ordinal)).toEqual([1, 2]);
    expect(session.messages[1]).toMatchObject({ markdown: "live text" });
    expect(session.oldestLoadedOrdinal).toBe(1);
    expect(session.historyStatus).toBe(AgentHistoryStatus.Complete);
  });

  test("stays pageable while the transcript has older rows", () => {
    const loaded = reduceAgentSessions(HYDRATED_VIEW, {
      kind: AgentSessionDispatchKind.HistoryLoaded,
      agentSessionId: SESSION_ID,
      page: {
        entries: [
          toTranscriptRow(5, AgentMessageRole.User, {
            kind: AgentTranscriptEntryKind.UserPrompt,
            text: "hello",
          }),
        ],
        nextBeforeOrdinal: 5,
      },
    });

    expect(readSession(loaded).historyStatus).toBe(AgentHistoryStatus.Idle);
    expect(readSession(loaded).oldestLoadedOrdinal).toBe(5);
  });

  test("records a failed page load once", () => {
    const failed = reduceAgentSessions(HYDRATED_VIEW, {
      kind: AgentSessionDispatchKind.HistoryFailed,
      agentSessionId: SESSION_ID,
    });

    expect(readSession(failed).historyStatus).toBe(AgentHistoryStatus.Failed);
    expect(
      reduceAgentSessions(failed, {
        kind: AgentSessionDispatchKind.HistoryFailed,
        agentSessionId: SESSION_ID,
      }),
    ).toBe(failed);
  });

  test("turns a failed turn row into the note the chat renders", () => {
    const loaded = reduceAgentSessions(HYDRATED_VIEW, {
      kind: AgentSessionDispatchKind.HistoryLoaded,
      agentSessionId: SESSION_ID,
      page: {
        entries: [
          toTranscriptRow(4, AgentMessageRole.Assistant, {
            kind: AgentTranscriptEntryKind.TurnResult,
            outcome: AgentTurnOutcome.Failed,
            errorKind: AgentTurnErrorKind.RateLimited,
            durationMs: 10,
            msToFirstToken: null,
            inputTokens: 0,
            outputTokens: 0,
            reportedCostNanoUsd: null,
            toolUseCount: 0,
            providerSessionId: null,
          }),
        ],
        nextBeforeOrdinal: null,
      },
    });

    expect(readSession(loaded).messages[0]).toEqual({
      kind: AgentMessageKind.SystemNote,
      id: `${SESSION_ID}:4`,
      ordinal: 4,
      note: {
        kind: AgentSystemNoteViewKind.TurnFailed,
        errorKind: AgentTurnErrorKind.RateLimited,
      },
    });
  });
});

describe("reduceAgentSessions unknown sessions", () => {
  test("ignores a frame for a session it is not holding", () => {
    expect(reduceAgentSessions(EMPTY_VIEW, toDeltaAction(1, "hi"))).toBe(
      EMPTY_VIEW,
    );
  });

  test("ignores discarding a session twice", () => {
    const discarded = reduceAgentSessions(HYDRATED_VIEW, {
      kind: AgentSessionDispatchKind.SessionDiscarded,
      agentSessionId: SESSION_ID,
    });

    expect(discarded.sessions).toEqual({});
    expect(
      reduceAgentSessions(discarded, {
        kind: AgentSessionDispatchKind.SessionDiscarded,
        agentSessionId: SESSION_ID,
      }),
    ).toBe(discarded);
  });
});
