import {
  CopilotMessagePayloadKind,
  CopilotMessageRole,
  CopilotMessageStatus,
} from "@/lib/enums/copilot";
import {
  AssessmentChatConnectionStatus,
  AssessmentChatDispatchKind,
  RecruiterChatServerFrameKind,
} from "@/lib/enums/recruiter-chat";
import type { AssessmentChatServerFrame } from "@/lib/schemas";
import type {
  AssessmentChatDispatch,
  AssessmentChatMessageView,
  AssessmentChatState,
  AssessmentChatTextMessageView,
  AssessmentChatToolMessageView,
} from "@/lib/types/recruiter-chat";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The store's state before any thread is attached. */
export const EMPTY_ASSESSMENT_CHAT_STATE: AssessmentChatState = {
  threadId: null,
  messages: [],
  lastSeq: null,
  connection: AssessmentChatConnectionStatus.Idle,
  isTurnActive: false,
  error: null,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Insert or replace the row at an ordinal, keeping the list sorted by ordinal. */
function upsertByOrdinal(
  messages: AssessmentChatMessageView[],
  next: AssessmentChatMessageView,
): AssessmentChatMessageView[] {
  const without = messages.filter((message) => message.ordinal !== next.ordinal);
  return [...without, next].sort((a, b) => a.ordinal - b.ordinal);
}

/** The row at an ordinal, or undefined when the turn has not created it yet. */
function findByOrdinal(
  messages: AssessmentChatMessageView[],
  ordinal: number,
): AssessmentChatMessageView | undefined {
  return messages.find((message) => message.ordinal === ordinal);
}

/** The next free ordinal, mirroring the server's `max + 1`. */
function nextOrdinal(messages: AssessmentChatMessageView[]): number {
  return messages.reduce((max, message) => Math.max(max, message.ordinal), -1) + 1;
}

// A turn's rounds stream one at a time, so once a later round or a tool call starts,
// every earlier round's row has stopped streaming even though no frame closed it.
/** Mark every streaming assistant row but one completed. */
function settleStreamingSegments(
  messages: AssessmentChatMessageView[],
  exceptOrdinal: number | null,
): AssessmentChatMessageView[] {
  return messages.map((message) =>
    message.kind === CopilotMessagePayloadKind.Text &&
    message.status === CopilotMessageStatus.Streaming &&
    message.ordinal !== exceptOrdinal
      ? { ...message, status: CopilotMessageStatus.Completed }
      : message,
  );
}

// A turn that dies mid-call never delivers those results, so the cards stop spinning.
/** Mark every tool row still waiting on its result failed. */
function failStreamingTools(
  messages: AssessmentChatMessageView[],
): AssessmentChatMessageView[] {
  return messages.map((message) =>
    message.kind === CopilotMessagePayloadKind.Tool &&
    message.status === CopilotMessageStatus.Streaming
      ? { ...message, status: CopilotMessageStatus.Failed }
      : message,
  );
}

/** The streaming assistant row at an ordinal, created empty when not seen yet. */
function streamingSegmentAt(
  messages: AssessmentChatMessageView[],
  ordinal: number,
): AssessmentChatTextMessageView {
  const existing = findByOrdinal(messages, ordinal);
  if (existing?.kind === CopilotMessagePayloadKind.Text) return existing;
  return {
    kind: CopilotMessagePayloadKind.Text,
    ordinal,
    role: CopilotMessageRole.Assistant,
    status: CopilotMessageStatus.Streaming,
    text: "",
    reasoning: "",
  };
}

/** Fold a validated server frame into the message list and turn flags. */
function reduceServerFrame(
  state: AssessmentChatState,
  frame: AssessmentChatServerFrame,
): AssessmentChatState {
  // A gap means the client's last seq fell out of the ring; the hook reloads the
  // thread from the DB, so the reducer must not advance seq past the gap here.
  if (frame.kind === RecruiterChatServerFrameKind.ReplayGap) return state;

  // Frames may be replayed; never fold one already seen, and always track the high
  // water mark so a reconnecting tab re-attaches from the right place.
  if (state.lastSeq !== null && frame.seq <= state.lastSeq) return state;
  const withSeq: AssessmentChatState = { ...state, lastSeq: frame.seq };

  switch (frame.kind) {
    case RecruiterChatServerFrameKind.Delta:
    case RecruiterChatServerFrameKind.ReasoningDelta: {
      const current = streamingSegmentAt(withSeq.messages, frame.ordinal);
      const row: AssessmentChatTextMessageView =
        frame.kind === RecruiterChatServerFrameKind.Delta
          ? { ...current, text: current.text + frame.text }
          : { ...current, reasoning: current.reasoning + frame.text };
      return {
        ...withSeq,
        messages: upsertByOrdinal(withSeq.messages, row),
        isTurnActive: true,
      };
    }
    case RecruiterChatServerFrameKind.SegmentStarted: {
      const settled = settleStreamingSegments(withSeq.messages, frame.ordinal);
      return {
        ...withSeq,
        messages: upsertByOrdinal(
          settled,
          streamingSegmentAt(settled, frame.ordinal),
        ),
        isTurnActive: true,
      };
    }
    case RecruiterChatServerFrameKind.ToolCall: {
      const row: AssessmentChatToolMessageView = {
        kind: CopilotMessagePayloadKind.Tool,
        ordinal: frame.ordinal,
        status: CopilotMessageStatus.Streaming,
        callId: frame.callId,
        name: frame.name,
        args: frame.args,
        result: null,
        truncated: false,
        isError: false,
      };
      return {
        ...withSeq,
        messages: upsertByOrdinal(
          settleStreamingSegments(withSeq.messages, null),
          row,
        ),
        isTurnActive: true,
      };
    }
    case RecruiterChatServerFrameKind.ToolResult: {
      const existing = findByOrdinal(withSeq.messages, frame.ordinal);
      const base: AssessmentChatToolMessageView =
        existing?.kind === CopilotMessagePayloadKind.Tool
          ? existing
          : {
              kind: CopilotMessagePayloadKind.Tool,
              ordinal: frame.ordinal,
              status: CopilotMessageStatus.Streaming,
              callId: frame.callId,
              name: frame.name,
              args: null,
              result: null,
              truncated: false,
              isError: false,
            };
      const row: AssessmentChatToolMessageView = {
        ...base,
        status: CopilotMessageStatus.Completed,
        result: frame.result,
        truncated: frame.truncated,
        isError: frame.isError,
      };
      return { ...withSeq, messages: upsertByOrdinal(withSeq.messages, row) };
    }
    case RecruiterChatServerFrameKind.Done:
      return {
        ...withSeq,
        messages: settleStreamingSegments(withSeq.messages, null),
        isTurnActive: false,
      };
    case RecruiterChatServerFrameKind.Canceled:
    case RecruiterChatServerFrameKind.Failed: {
      const message =
        frame.kind === RecruiterChatServerFrameKind.Failed ? frame.message : null;
      const existing = findByOrdinal(withSeq.messages, frame.ordinal);
      const row: AssessmentChatTextMessageView =
        existing?.kind === CopilotMessagePayloadKind.Text
          ? { ...existing, status: CopilotMessageStatus.Failed }
          : {
              kind: CopilotMessagePayloadKind.Text,
              ordinal: frame.ordinal,
              role: CopilotMessageRole.Assistant,
              status: CopilotMessageStatus.Failed,
              text: "",
              reasoning: "",
            };
      return {
        ...withSeq,
        messages: upsertByOrdinal(
          failStreamingTools(
            settleStreamingSegments(withSeq.messages, frame.ordinal),
          ),
          row,
        ),
        isTurnActive: false,
        error: message,
      };
    }
  }
}

// /////////////////////////////////////////////
/* Helpers — export */
// /////////////////////////////////////////////

/** Fold one dispatch into the chat state; pure, so the store is a thin wrapper. */
export function reduceAssessmentChat(
  state: AssessmentChatState,
  action: AssessmentChatDispatch,
): AssessmentChatState {
  switch (action.kind) {
    case AssessmentChatDispatchKind.ThreadReset:
      return {
        ...EMPTY_ASSESSMENT_CHAT_STATE,
        connection: state.connection,
      };
    case AssessmentChatDispatchKind.ThreadLoaded:
      return {
        ...state,
        threadId: action.thread.threadId,
        messages: [...action.thread.messages].sort(
          (a, b) => a.ordinal - b.ordinal,
        ),
        lastSeq: null,
        isTurnActive: action.thread.messages.some(
          (message) =>
            message.kind === CopilotMessagePayloadKind.Text &&
            message.status === CopilotMessageStatus.Streaming,
        ),
        error: null,
      };
    case AssessmentChatDispatchKind.ConnectionChanged:
      return { ...state, connection: action.connection };
    case AssessmentChatDispatchKind.UserMessageSent: {
      const row: AssessmentChatTextMessageView = {
        kind: CopilotMessagePayloadKind.Text,
        ordinal: nextOrdinal(state.messages),
        role: CopilotMessageRole.User,
        status: CopilotMessageStatus.Completed,
        text: action.text,
        reasoning: "",
      };
      return {
        ...state,
        messages: upsertByOrdinal(state.messages, row),
        isTurnActive: true,
        error: null,
      };
    }
    case AssessmentChatDispatchKind.ServerFrame:
      return reduceServerFrame(state, action.frame);
    case AssessmentChatDispatchKind.TurnTimedOut: {
      // A stale timer that fires after the turn already settled must not resurrect
      // a failure or clobber a completed answer.
      if (!state.isTurnActive) return state;
      const last = state.messages.at(-1);
      const row: AssessmentChatTextMessageView =
        last?.kind === CopilotMessagePayloadKind.Text &&
        last.role === CopilotMessageRole.Assistant
          ? { ...last, status: CopilotMessageStatus.Failed }
          : {
              kind: CopilotMessagePayloadKind.Text,
              ordinal: nextOrdinal(state.messages),
              role: CopilotMessageRole.Assistant,
              status: CopilotMessageStatus.Failed,
              text: "",
              reasoning: "",
            };
      return {
        ...state,
        messages: upsertByOrdinal(failStreamingTools(state.messages), row),
        isTurnActive: false,
        error: action.message,
      };
    }
  }
}
