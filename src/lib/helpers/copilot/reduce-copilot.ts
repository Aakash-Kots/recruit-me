import {
  CopilotConnectionStatus,
  CopilotDispatchKind,
  CopilotMessagePayloadKind,
  CopilotMessageStatus,
  CopilotServerFrameKind,
  CopilotTurnFailure,
} from "@/lib/enums/copilot";
import { addCopilotCitationTargets } from "@/lib/helpers/copilot/collect-copilot-citations";
import { addCopilotEntityTargets } from "@/lib/helpers/copilot/collect-copilot-entity-targets";
import type { CopilotActionView, CopilotServerFrame } from "@/lib/schemas";
import type {
  CopilotDispatch,
  CopilotMessageView,
  CopilotState,
  CopilotTextMessageView,
  CopilotToolMessageView,
  CopilotUserMessageView,
} from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The reducer's state before any thread is attached. */
export const EMPTY_COPILOT_STATE: CopilotState = {
  threadId: null,
  messages: [],
  lastSeq: null,
  connection: CopilotConnectionStatus.Idle,
  closure: null,
  isTurnActive: false,
  actionDecisions: {},
  entityTargets: new Map(),
  citationTargets: new Map(),
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Replacing in place is the streaming hot path: every delta lands on a row that
// already exists, so only a brand-new row pays for the sort.
/** Insert or replace the row at an ordinal, keeping the list sorted by ordinal. */
function upsertByOrdinal(
  messages: CopilotMessageView[],
  next: CopilotMessageView,
): CopilotMessageView[] {
  if (messages.some((message) => message.ordinal === next.ordinal)) {
    return messages.map((message) =>
      message.ordinal === next.ordinal ? next : message,
    );
  }
  return [...messages, next].sort((a, b) => a.ordinal - b.ordinal);
}

/** The row at an ordinal, or undefined when the turn has not created it yet. */
function findByOrdinal(
  messages: CopilotMessageView[],
  ordinal: number,
): CopilotMessageView | undefined {
  return messages.find((message) => message.ordinal === ordinal);
}

/** The next free ordinal, mirroring the server's `max + 1`. */
function nextOrdinal(messages: CopilotMessageView[]): number {
  return (
    messages.reduce((max, message) => Math.max(max, message.ordinal), -1) + 1
  );
}

// A turn's rounds stream one at a time, so once a later round or a tool call starts,
// every earlier round's row has stopped streaming even though no frame closed it.
/** Mark every streaming assistant row but one completed. */
function settleStreamingSegments(
  messages: CopilotMessageView[],
  exceptOrdinal: number | null,
): CopilotMessageView[] {
  return messages.map((message) =>
    message.kind === CopilotMessagePayloadKind.Text &&
    message.status === CopilotMessageStatus.Streaming &&
    message.ordinal !== exceptOrdinal
      ? { ...message, status: CopilotMessageStatus.Completed }
      : message,
  );
}

// A dead turn or a closed socket delivers nothing more, so every row still waiting
// on the server, including an optimistic prompt it never accepted, stops spinning.
/** Mark every streaming row failed. */
function failStreamingRows(
  messages: CopilotMessageView[],
): CopilotMessageView[] {
  return messages.map((message) => {
    if (message.status !== CopilotMessageStatus.Streaming) return message;
    return message.kind === CopilotMessagePayloadKind.Text
      ? {
          ...message,
          status: CopilotMessageStatus.Failed,
          failure: CopilotTurnFailure.Errored,
        }
      : { ...message, status: CopilotMessageStatus.Failed };
  });
}

/** The streaming assistant row at an ordinal, created empty when not seen yet. */
function streamingSegmentAt(
  messages: CopilotMessageView[],
  ordinal: number,
): CopilotTextMessageView {
  const existing = findByOrdinal(messages, ordinal);
  if (existing?.kind === CopilotMessagePayloadKind.Text) return existing;
  return {
    kind: CopilotMessagePayloadKind.Text,
    ordinal,
    status: CopilotMessageStatus.Streaming,
    text: "",
    durationMs: null,
    failure: null,
  };
}

/** Every tool row whose action matches the given one's id, carrying it instead. */
function replaceAction(
  messages: CopilotMessageView[],
  action: CopilotActionView,
): CopilotMessageView[] {
  return messages.map((message) =>
    message.kind === CopilotMessagePayloadKind.Tool &&
    message.action?.id === action.id
      ? { ...message, action }
      : message,
  );
}

/** The pending decisions minus one action's. */
function withoutDecision(
  decisions: CopilotState["actionDecisions"],
  actionId: string,
): CopilotState["actionDecisions"] {
  return Object.fromEntries(
    Object.entries(decisions).filter(([id]) => id !== actionId),
  );
}

/** Fold a validated server frame into the message list and turn flags. */
function reduceServerFrame(
  state: CopilotState,
  frame: CopilotServerFrame,
): CopilotState {
  // A gap means the client's last seq fell out of the ring; the hook reloads the
  // thread from the DB, so the reducer must not advance seq past the gap here.
  if (frame.kind === CopilotServerFrameKind.ReplayGap) return state;

  // A decision's outcome is folded whatever its seq: a status only leaves pending
  // once, and a hub recreated since the turn restarts its clock.
  if (frame.kind === CopilotServerFrameKind.ActionUpdated) {
    return {
      ...state,
      messages: replaceAction(state.messages, frame.action),
      lastSeq: Math.max(state.lastSeq ?? frame.seq, frame.seq),
      actionDecisions: withoutDecision(state.actionDecisions, frame.action.id),
    };
  }
  // Sent to this socket alone and never ringed, so it carries no replay position.
  if (frame.kind === CopilotServerFrameKind.ActionDecisionFailed) {
    return {
      ...state,
      actionDecisions: withoutDecision(state.actionDecisions, frame.actionId),
    };
  }

  // Frames may be replayed; never fold one already seen, and always track the high
  // water mark so a reconnecting tab re-attaches from the right place.
  if (state.lastSeq !== null && frame.seq <= state.lastSeq) return state;
  const withSeq: CopilotState = { ...state, lastSeq: frame.seq };

  switch (frame.kind) {
    // The sending tab swaps its optimistic prompt for the server's row; any other
    // tab or a reading manager sees the prompt for the first time here.
    case CopilotServerFrameKind.UserAccepted: {
      const row: CopilotUserMessageView = {
        kind: CopilotMessagePayloadKind.User,
        ordinal: frame.ordinal,
        status: CopilotMessageStatus.Completed,
        text: frame.text,
        focus: frame.focus,
        sentAt: frame.sentAt,
      };
      const withoutOptimistic = withSeq.messages.filter(
        (message) =>
          message.kind !== CopilotMessagePayloadKind.User ||
          message.status !== CopilotMessageStatus.Streaming,
      );
      return {
        ...withSeq,
        messages: upsertByOrdinal(withoutOptimistic, row),
        isTurnActive: true,
        entityTargets: addCopilotEntityTargets(withSeq.entityTargets, [row]),
      };
    }
    case CopilotServerFrameKind.Delta: {
      const current = streamingSegmentAt(withSeq.messages, frame.ordinal);
      return {
        ...withSeq,
        messages: upsertByOrdinal(withSeq.messages, {
          ...current,
          text: current.text + frame.text,
        }),
        isTurnActive: true,
      };
    }
    // Reasoning is never shown, so its text is not kept: once the round's row exists
    // the message list stays the same array and nothing downstream re-renders.
    case CopilotServerFrameKind.ReasoningDelta: {
      if (findByOrdinal(withSeq.messages, frame.ordinal) !== undefined) {
        return { ...withSeq, isTurnActive: true };
      }
      return {
        ...withSeq,
        messages: upsertByOrdinal(
          withSeq.messages,
          streamingSegmentAt(withSeq.messages, frame.ordinal),
        ),
        isTurnActive: true,
      };
    }
    case CopilotServerFrameKind.SegmentStarted: {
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
    case CopilotServerFrameKind.ToolCall: {
      const row: CopilotToolMessageView = {
        kind: CopilotMessagePayloadKind.Tool,
        ordinal: frame.ordinal,
        status: CopilotMessageStatus.Streaming,
        callId: frame.callId,
        name: frame.name,
        args: frame.args,
        result: null,
        truncated: false,
        isError: false,
        action: null,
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
    case CopilotServerFrameKind.ToolResult: {
      const existing = findByOrdinal(withSeq.messages, frame.ordinal);
      const base: CopilotToolMessageView =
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
              action: null,
            };
      const row: CopilotToolMessageView = {
        ...base,
        status: CopilotMessageStatus.Completed,
        result: frame.result,
        truncated: frame.truncated,
        isError: frame.isError,
      };
      return {
        ...withSeq,
        messages: upsertByOrdinal(withSeq.messages, row),
        entityTargets: addCopilotEntityTargets(withSeq.entityTargets, [row]),
        citationTargets: addCopilotCitationTargets(withSeq.citationTargets, [
          row,
        ]),
      };
    }
    case CopilotServerFrameKind.ActionProposed: {
      const existing = findByOrdinal(withSeq.messages, frame.ordinal);
      if (existing?.kind !== CopilotMessagePayloadKind.Tool) return withSeq;
      return {
        ...withSeq,
        messages: upsertByOrdinal(withSeq.messages, {
          ...existing,
          action: frame.action,
        }),
      };
    }
    // The final round carries the turn's wall time, which the steps line shows.
    case CopilotServerFrameKind.Done: {
      const settled = settleStreamingSegments(withSeq.messages, null);
      const row: CopilotTextMessageView = {
        ...streamingSegmentAt(settled, frame.ordinal),
        status: CopilotMessageStatus.Completed,
        durationMs: frame.durationMs,
      };
      return {
        ...withSeq,
        messages: upsertByOrdinal(settled, row),
        isTurnActive: false,
      };
    }
    case CopilotServerFrameKind.Canceled:
    case CopilotServerFrameKind.Failed: {
      const failure =
        frame.kind === CopilotServerFrameKind.Failed
          ? frame.reason
          : CopilotTurnFailure.Canceled;
      const existing = findByOrdinal(withSeq.messages, frame.ordinal);
      const row: CopilotTextMessageView =
        existing?.kind === CopilotMessagePayloadKind.Text
          ? { ...existing, status: CopilotMessageStatus.Failed, failure }
          : {
              kind: CopilotMessagePayloadKind.Text,
              ordinal: frame.ordinal,
              status: CopilotMessageStatus.Failed,
              text: "",
              durationMs: null,
              failure,
            };
      return {
        ...withSeq,
        messages: upsertByOrdinal(
          failStreamingRows(
            settleStreamingSegments(withSeq.messages, frame.ordinal),
          ),
          row,
        ),
        isTurnActive: false,
      };
    }
  }
}

// /////////////////////////////////////////////
/* Helpers — export */
// /////////////////////////////////////////////

/** Fold one dispatch into the copilot state; pure, so the socket hook can `useReducer` it. */
export function reduceCopilot(
  state: CopilotState,
  action: CopilotDispatch,
): CopilotState {
  switch (action.kind) {
    // Another thread's records are not this one's to link, so the targets restart.
    case CopilotDispatchKind.ThreadLoaded:
      return {
        ...state,
        threadId: action.thread.threadId,
        messages: [...action.thread.messages].sort(
          (a, b) => a.ordinal - b.ordinal,
        ),
        lastSeq: null,
        closure: null,
        isTurnActive: action.thread.messages.some(
          (message) =>
            message.kind === CopilotMessagePayloadKind.Text &&
            message.status === CopilotMessageStatus.Streaming,
        ),
        actionDecisions: {},
        entityTargets: addCopilotEntityTargets(
          new Map(),
          action.thread.messages,
        ),
        citationTargets: addCopilotCitationTargets(
          new Map(),
          action.thread.messages,
        ),
      };
    case CopilotDispatchKind.ConnectionChanged:
      return { ...state, connection: action.connection, closure: null };
    case CopilotDispatchKind.ConnectionClosed:
      return {
        ...state,
        messages: failStreamingRows(state.messages),
        connection: CopilotConnectionStatus.Closed,
        closure: action.closure,
        isTurnActive: false,
        actionDecisions: {},
      };
    case CopilotDispatchKind.UserMessageSent: {
      const row: CopilotUserMessageView = {
        kind: CopilotMessagePayloadKind.User,
        ordinal: nextOrdinal(state.messages),
        status: CopilotMessageStatus.Streaming,
        text: action.text,
        focus: action.focus,
        sentAt: action.sentAt,
      };
      return {
        ...state,
        messages: upsertByOrdinal(state.messages, row),
        isTurnActive: true,
        entityTargets: addCopilotEntityTargets(state.entityTargets, [row]),
      };
    }
    case CopilotDispatchKind.ServerFrames:
      return action.frames.reduce(reduceServerFrame, state);
    case CopilotDispatchKind.TurnTimedOut: {
      // A stale timer that fires after the turn already settled must not resurrect
      // a failure or clobber a completed answer.
      if (!state.isTurnActive) return state;
      const last = state.messages.at(-1);
      const row: CopilotTextMessageView =
        last?.kind === CopilotMessagePayloadKind.Text
          ? {
              ...last,
              status: CopilotMessageStatus.Failed,
              failure: CopilotTurnFailure.Errored,
            }
          : {
              kind: CopilotMessagePayloadKind.Text,
              ordinal: nextOrdinal(state.messages),
              status: CopilotMessageStatus.Failed,
              text: "",
              durationMs: null,
              failure: CopilotTurnFailure.Errored,
            };
      return {
        ...state,
        messages: upsertByOrdinal(failStreamingRows(state.messages), row),
        isTurnActive: false,
      };
    }
    case CopilotDispatchKind.ActionDecisionSent:
      return {
        ...state,
        actionDecisions: {
          ...state.actionDecisions,
          [action.actionId]: action.decision,
        },
      };
  }
}
