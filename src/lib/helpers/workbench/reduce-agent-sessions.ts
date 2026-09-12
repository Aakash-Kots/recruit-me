import { WORKBENCH_DEFAULT_SESSION_TITLE } from "@/lib/constants/workbench";
import {
  AgentHistoryStatus,
  AgentMessageKind,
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
} from "@/lib/enums/workbench";
import { deriveSessionTitle } from "@/lib/helpers/workbench/derive-session-title";
import {
  toAgentMessageId,
  toPendingAgentMessageId,
} from "@/lib/helpers/workbench/to-agent-message-id";
import { toPendingAgentSessionId } from "@/lib/helpers/workbench/to-agent-session-id";
import type { TruncatedText, WorkbenchServerFrame } from "@/lib/schemas";
import type {
  AgentComposerDraft,
  AgentMessage,
  AgentSessionChatView,
  AgentSessionDispatch,
  AgentSessionsView,
  AgentSystemNoteView,
  AgentTranscriptRow,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UpdateSession = (session: AgentSessionChatView) => AgentSessionChatView;

type CreateChatViewInput = {
  id: string;
  worktreeId: string;
  title: string;
  status: AgentSessionStatus;
};

type CompleteToolUseInput = {
  session: AgentSessionChatView;
  toolUseId: string;
  status: ToolUseStatus;
  output: TruncatedText | null;
  durationMs: number | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A pending prompt has no ordinal yet, so it borrows one past every real row and
// sorts to the bottom until `prompt_accepted` gives it the real one.
const PENDING_MESSAGE_ORDINAL = Number.MAX_SAFE_INTEGER;

const EMPTY_DRAFT: AgentComposerDraft = {
  text: "",
  composeStartedAt: null,
  pastedCharCount: 0,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function createChatView({
  id,
  worktreeId,
  title,
  status,
}: CreateChatViewInput): AgentSessionChatView {
  return {
    id,
    worktreeId,
    title,
    status,
    queuePosition: null,
    // Optimistic: a tab claims the seat the moment its session is shown, so the
    // banner is for a real demotion rather than for the attach round trip.
    isDriver: true,
    isInterrupting: false,
    messages: [],
    oldestLoadedOrdinal: null,
    historyStatus: AgentHistoryStatus.Idle,
    replayGeneration: 0,
    turnStartedAt: null,
    lastError: null,
    hasUnseenActivity: false,
    draft: EMPTY_DRAFT,
  };
}

// Ties keep insertion order, which is what lets two prompts sent back to back
// stay in the order they were typed while they share the pending ordinal.
function insertMessage(
  messages: readonly AgentMessage[],
  message: AgentMessage,
): readonly AgentMessage[] {
  const index = messages.findIndex(
    (existing) => existing.ordinal > message.ordinal,
  );

  return index === -1
    ? [...messages, message]
    : [...messages.slice(0, index), message, ...messages.slice(index)];
}

function replaceMessage(
  messages: readonly AgentMessage[],
  index: number,
  message: AgentMessage,
): readonly AgentMessage[] {
  return messages.map((existing, at) => (at === index ? message : existing));
}

function findMessageIndex(
  messages: readonly AgentMessage[],
  id: string,
): number {
  return messages.findIndex((message) => message.id === id);
}

function withMessages(
  session: AgentSessionChatView,
  messages: readonly AgentMessage[],
): AgentSessionChatView {
  return messages === session.messages ? session : { ...session, messages };
}

// Deltas accumulate into the message their ordinal reserved; the final
// `assistant_message` for the same ordinal replaces whatever they built up.
function appendAssistantDelta(
  session: AgentSessionChatView,
  ordinal: number,
  text: string,
): AgentSessionChatView {
  const id = toAgentMessageId({ agentSessionId: session.id, ordinal });
  const index = findMessageIndex(session.messages, id);
  const existing = index === -1 ? undefined : session.messages[index];

  if (existing === undefined) {
    return withMessages(
      session,
      insertMessage(session.messages, {
        kind: AgentMessageKind.AgentText,
        id,
        ordinal,
        markdown: text,
        isStreaming: true,
      }),
    );
  }
  if (existing.kind !== AgentMessageKind.AgentText || !existing.isStreaming) {
    return session;
  }

  return withMessages(
    session,
    replaceMessage(session.messages, index, {
      ...existing,
      markdown: `${existing.markdown}${text}`,
    }),
  );
}

function setAssistantMessage(
  session: AgentSessionChatView,
  ordinal: number,
  text: string,
): AgentSessionChatView {
  const id = toAgentMessageId({ agentSessionId: session.id, ordinal });
  const index = findMessageIndex(session.messages, id);
  const existing = index === -1 ? undefined : session.messages[index];
  const message: AgentMessage = {
    kind: AgentMessageKind.AgentText,
    id,
    ordinal,
    markdown: text,
    isStreaming: false,
  };

  if (existing === undefined) {
    return withMessages(session, insertMessage(session.messages, message));
  }
  if (
    existing.kind === AgentMessageKind.AgentText &&
    existing.markdown === text &&
    !existing.isStreaming
  ) {
    return session;
  }

  return withMessages(
    session,
    replaceMessage(session.messages, index, message),
  );
}

function upsertNote(
  session: AgentSessionChatView,
  ordinal: number,
  note: AgentSystemNoteView,
): AgentSessionChatView {
  const id = toAgentMessageId({ agentSessionId: session.id, ordinal });
  if (findMessageIndex(session.messages, id) !== -1) return session;

  return withMessages(
    session,
    insertMessage(session.messages, {
      kind: AgentMessageKind.SystemNote,
      id,
      ordinal,
      note,
    }),
  );
}

function completeToolUse({
  session,
  toolUseId,
  status,
  output,
  durationMs,
}: CompleteToolUseInput): AgentSessionChatView {
  const index = session.messages.findIndex(
    (message) =>
      message.kind === AgentMessageKind.ToolUse &&
      message.toolUseId === toolUseId,
  );
  const existing = index === -1 ? undefined : session.messages[index];
  if (existing === undefined || existing.kind !== AgentMessageKind.ToolUse) {
    return session;
  }
  if (existing.status === status && existing.durationMs === durationMs) {
    return session;
  }

  return withMessages(
    session,
    replaceMessage(session.messages, index, {
      ...existing,
      status,
      output,
      durationMs,
    }),
  );
}

// A turn cannot end with a tool still spinning: whatever the runtime was doing
// when it stopped, the card has to say that it did not finish.
function interruptRunningToolUses(
  session: AgentSessionChatView,
): AgentSessionChatView {
  const hasRunning = session.messages.some(
    (message) =>
      message.kind === AgentMessageKind.ToolUse &&
      message.status === ToolUseStatus.Running,
  );
  if (!hasRunning) return session;

  return withMessages(
    session,
    session.messages.map((message) =>
      message.kind === AgentMessageKind.ToolUse &&
      message.status === ToolUseStatus.Running
        ? { ...message, status: ToolUseStatus.Interrupted }
        : message,
    ),
  );
}

function toOutcomeStatus(outcome: AgentTurnOutcome): AgentSessionStatus {
  switch (outcome) {
    case AgentTurnOutcome.Completed:
      return AgentSessionStatus.Idle;
    case AgentTurnOutcome.Interrupted:
      return AgentSessionStatus.Interrupted;
    case AgentTurnOutcome.Failed:
      return AgentSessionStatus.Errored;
  }
}

function toOutcomeNote(
  outcome: AgentTurnOutcome,
  errorKind: AgentTurnErrorKind | null,
): AgentSystemNoteView | null {
  switch (outcome) {
    case AgentTurnOutcome.Completed:
      return null;
    case AgentTurnOutcome.Interrupted:
      return { kind: AgentSystemNoteViewKind.TurnInterrupted };
    case AgentTurnOutcome.Failed:
      return {
        kind: AgentSystemNoteViewKind.TurnFailed,
        errorKind: errorKind ?? AgentTurnErrorKind.Unknown,
      };
  }
}

// The prompt the candidate typed is already on screen under a pending id; this
// moves it onto the ordinal the daemon reserved so a reload finds the same row.
function acceptPendingPrompt(
  session: AgentSessionChatView,
  requestId: string,
  ordinal: number,
  text: string,
): AgentSessionChatView {
  const pendingId = toPendingAgentMessageId({
    agentSessionId: session.id,
    requestId,
  });
  const id = toAgentMessageId({ agentSessionId: session.id, ordinal });
  const message: AgentMessage = {
    kind: AgentMessageKind.UserPrompt,
    id,
    ordinal,
    text,
    isPending: false,
  };
  const pendingIndex = findMessageIndex(session.messages, pendingId);

  if (pendingIndex === -1) {
    return findMessageIndex(session.messages, id) === -1
      ? withMessages(session, insertMessage(session.messages, message))
      : session;
  }

  return withMessages(
    session,
    insertMessage(
      session.messages.filter((_, at) => at !== pendingIndex),
      message,
    ),
  );
}

function applyAgentFrame(
  session: AgentSessionChatView,
  frame: Extract<WorkbenchServerFrame, { channel: WorkbenchChannel.Agent }>,
): AgentSessionChatView {
  switch (frame.kind) {
    // Nothing on screen is keyed by the provider's own session id, so knowing it
    // would only be state the chat never reads.
    case AgentStreamEventKind.SessionInit:
      return session;

    case AgentStreamEventKind.AssistantDelta:
      return appendAssistantDelta(
        session,
        frame.payload.ordinal,
        frame.payload.text,
      );

    case AgentStreamEventKind.AssistantMessage:
      return setAssistantMessage(
        session,
        frame.payload.ordinal,
        frame.payload.text,
      );

    case AgentStreamEventKind.ToolUse: {
      const { ordinal, toolUseId, toolKind, detail } = frame.payload;
      const id = toAgentMessageId({ agentSessionId: session.id, ordinal });
      if (findMessageIndex(session.messages, id) !== -1) return session;

      return withMessages(
        session,
        insertMessage(session.messages, {
          kind: AgentMessageKind.ToolUse,
          id,
          ordinal,
          toolUseId,
          toolKind,
          detail,
          status: ToolUseStatus.Running,
          output: null,
          durationMs: null,
        }),
      );
    }

    case AgentStreamEventKind.ToolResult:
      return completeToolUse({
        session,
        toolUseId: frame.payload.toolUseId,
        status: frame.payload.isError
          ? ToolUseStatus.Failed
          : ToolUseStatus.Succeeded,
        output: frame.payload.output,
        durationMs: frame.payload.durationMs,
      });

    case AgentStreamEventKind.TurnResult: {
      const { ordinal, outcome, errorKind } = frame.payload;
      const note = toOutcomeNote(outcome, errorKind);
      const settled = interruptRunningToolUses(session);

      return {
        ...(note === null ? settled : upsertNote(settled, ordinal, note)),
        status: toOutcomeStatus(outcome),
        queuePosition: null,
        isInterrupting: false,
        turnStartedAt: null,
        hasUnseenActivity: true,
      };
    }

    case AgentStreamEventKind.AgentError:
      return {
        ...session,
        lastError: {
          code: frame.payload.errorKind,
          message: frame.payload.message,
        },
      };

    case AgentServerFrameKind.PromptAccepted:
      return acceptPendingPrompt(
        session,
        frame.payload.requestId,
        frame.payload.ordinal,
        frame.payload.text,
      );

    // Never `interrupted` or `errored`: how a turn ended is only ever said by
    // the `turn_result` that ended it.
    case AgentServerFrameKind.TurnState: {
      const { status, queuePosition, turnStartedAt } = frame.payload;
      if (
        session.status === status &&
        session.queuePosition === queuePosition &&
        session.turnStartedAt === turnStartedAt
      ) {
        return session;
      }

      return {
        ...session,
        status,
        queuePosition,
        turnStartedAt,
        isInterrupting:
          status === AgentSessionStatus.Running && session.isInterrupting,
      };
    }

    case AgentServerFrameKind.DriverChanged:
      return session.isDriver === frame.payload.isDriver
        ? session
        : { ...session, isDriver: frame.payload.isDriver };
  }
}

// History fills gaps rather than overwriting: a live frame is newer than any row
// Postgres can hand back, so an id already on screen is left exactly as it is.
function applyHistoryRow(
  session: AgentSessionChatView,
  row: AgentTranscriptRow,
): AgentSessionChatView {
  const id = toAgentMessageId({
    agentSessionId: session.id,
    ordinal: row.ordinal,
  });
  if (
    row.entry.kind !== AgentTranscriptEntryKind.ToolResult &&
    findMessageIndex(session.messages, id) !== -1
  ) {
    return session;
  }

  switch (row.entry.kind) {
    case AgentTranscriptEntryKind.UserPrompt:
      return withMessages(
        session,
        insertMessage(session.messages, {
          kind: AgentMessageKind.UserPrompt,
          id,
          ordinal: row.ordinal,
          text: row.entry.text,
          isPending: false,
        }),
      );

    // `isPartial` is a durability detail: a reloaded transcript is finished text
    // by definition, and the final row for the ordinal overwrote the partial one.
    case AgentTranscriptEntryKind.AssistantText:
      return withMessages(
        session,
        insertMessage(session.messages, {
          kind: AgentMessageKind.AgentText,
          id,
          ordinal: row.ordinal,
          markdown: row.entry.text,
          isStreaming: false,
        }),
      );

    case AgentTranscriptEntryKind.ToolUse:
      return withMessages(
        session,
        insertMessage(session.messages, {
          kind: AgentMessageKind.ToolUse,
          id,
          ordinal: row.ordinal,
          toolUseId: row.entry.toolUseId,
          toolKind: row.entry.toolKind,
          detail: row.entry.detail,
          status: ToolUseStatus.Running,
          output: null,
          durationMs: null,
        }),
      );

    case AgentTranscriptEntryKind.ToolResult:
      return completeToolUse({
        session,
        toolUseId: row.entry.toolUseId,
        status: row.entry.isError
          ? ToolUseStatus.Failed
          : ToolUseStatus.Succeeded,
        output: row.entry.output,
        durationMs: row.entry.durationMs,
      });

    case AgentTranscriptEntryKind.TurnResult: {
      const note = toOutcomeNote(row.entry.outcome, row.entry.errorKind);

      return note === null ? session : upsertNote(session, row.ordinal, note);
    }

    case AgentTranscriptEntryKind.SystemNote:
      return upsertNote(session, row.ordinal, {
        kind: AgentSystemNoteViewKind.SandboxRecreated,
      });
  }
}

function withSession(
  view: AgentSessionsView,
  agentSessionId: string,
  update: UpdateSession,
): AgentSessionsView {
  const session = view.sessions[agentSessionId];
  if (session === undefined) return view;

  const next = update(session);
  if (next === session) return view;

  return { ...view, sessions: { ...view.sessions, [agentSessionId]: next } };
}

// A refused prompt is the one control error the chat can place precisely: its
// `requestId` still names the message sitting on screen under a pending id.
function rejectPendingPrompt(
  view: AgentSessionsView,
  requestId: string,
  code: string,
  message: string,
): AgentSessionsView {
  const pendingSuffix = `:pending:${requestId}`;
  const owner = Object.values(view.sessions).find((session) =>
    session.messages.some((entry) => entry.id.endsWith(pendingSuffix)),
  );
  if (owner === undefined) return view;

  const rejected = owner.messages.find((entry) =>
    entry.id.endsWith(pendingSuffix),
  );
  const text =
    rejected?.kind === AgentMessageKind.UserPrompt ? rejected.text : "";

  return withSession(view, owner.id, (session) => ({
    ...session,
    messages: session.messages.filter(
      (entry) => !entry.id.endsWith(pendingSuffix),
    ),
    status:
      session.status === AgentSessionStatus.Running
        ? AgentSessionStatus.Idle
        : session.status,
    draft:
      session.draft.text === ""
        ? { ...session.draft, text }
        : session.draft,
    lastError: { code, message },
  }));
}

function reduceServerFrame(
  view: AgentSessionsView,
  frame: WorkbenchServerFrame,
): AgentSessionsView {
  switch (frame.channel) {
    case WorkbenchChannel.Agent:
      return withSession(view, frame.channelId, (session) =>
        applyAgentFrame(session, frame),
      );

    case WorkbenchChannel.Terminal:
    case WorkbenchChannel.Fs:
      return view;

    case WorkbenchChannel.Control:
      switch (frame.kind) {
        // The conversation is intact in Postgres; only the browser's copy is
        // short a stretch, so a generation bump asks an effect to refetch it.
        case ControlServerFrameKind.ReplayGap: {
          const { channel, channelId } = frame.payload;
          if (channel !== WorkbenchChannel.Agent || channelId === null) {
            return view;
          }

          return withSession(view, channelId, (session) => ({
            ...session,
            replayGeneration: session.replayGeneration + 1,
          }));
        }

        case ControlServerFrameKind.Error:
          return frame.payload.requestId === null
            ? view
            : rejectPendingPrompt(
                view,
                frame.payload.requestId,
                frame.payload.code,
                frame.payload.message,
              );

        case ControlServerFrameKind.BootstrapProgress:
        case ControlServerFrameKind.Status:
        case ControlServerFrameKind.AgentCredentialChanged:
        case ControlServerFrameKind.WorktreeMaterialized:
        case ControlServerFrameKind.WorktreeMaterializeFailed:
        case ControlServerFrameKind.WorktreeRemoved:
        case ControlServerFrameKind.WorktreeRemoveBlocked:
        case ControlServerFrameKind.WorktreeGitStatus:
        case ControlServerFrameKind.WorktreeSafety:
          return view;
      }
  }
}

// The store is only wiring: every id here is derived and every branch returns
// the view it was given when nothing moved, so a selector re-renders one pane.
/** Fold one transition into every agent session the page is holding. */
export function reduceAgentSessions(
  view: AgentSessionsView,
  action: AgentSessionDispatch,
): AgentSessionsView {
  switch (action.kind) {
    case AgentSessionDispatchKind.ServerFrame:
      return reduceServerFrame(view, action.frame);

    // Never clobbers a session already on screen: the socket's frames are newer
    // than anything the page loader read.
    case AgentSessionDispatchKind.SessionsHydrated: {
      const added = action.sessions.filter(
        (session) => view.sessions[session.id] === undefined,
      );
      if (added.length === 0) return view;

      return {
        ...view,
        sessions: {
          ...view.sessions,
          ...Object.fromEntries(
            added.map((session) => [
              session.id,
              createChatView({
                id: session.id,
                worktreeId: session.worktreeId,
                title: session.title,
                status: session.status,
              }),
            ]),
          ),
        },
      };
    }

    case AgentSessionDispatchKind.SessionCreated: {
      const id = toPendingAgentSessionId(view.nextPendingSessionIndex);

      return {
        nextPendingSessionIndex: view.nextPendingSessionIndex + 1,
        sessions: {
          ...view.sessions,
          [id]: createChatView({
            id,
            worktreeId: action.worktreeId,
            title: WORKBENCH_DEFAULT_SESSION_TITLE,
            status: AgentSessionStatus.Idle,
          }),
        },
      };
    }

    // In place, keeping the messages and the half-written draft: the candidate
    // may well have typed through the round trip that assigned the real id.
    case AgentSessionDispatchKind.SessionRekeyed: {
      const pending = view.sessions[action.pendingSessionId];
      if (pending === undefined) return view;

      const { [action.pendingSessionId]: _removed, ...rest } = view.sessions;
      const id = action.session.id;

      return {
        ...view,
        sessions: {
          ...rest,
          [id]: {
            ...pending,
            id,
            worktreeId: action.session.worktreeId,
            status: action.session.status,
            messages: pending.messages.map((message) => ({
              ...message,
              id: message.id.replace(action.pendingSessionId, id),
            })),
          },
        },
      };
    }

    case AgentSessionDispatchKind.SessionDiscarded: {
      if (view.sessions[action.agentSessionId] === undefined) return view;
      const { [action.agentSessionId]: _removed, ...rest } = view.sessions;

      return { ...view, sessions: rest };
    }

    case AgentSessionDispatchKind.SessionViewed:
      return withSession(view, action.agentSessionId, (session) =>
        session.hasUnseenActivity
          ? { ...session, hasUnseenActivity: false }
          : session,
      );

    // Optimistic on purpose: the prompt is on screen and the composer is a Stop
    // button before the daemon has answered, and `prompt_accepted` reconciles.
    case AgentSessionDispatchKind.PromptSent:
      return withSession(view, action.agentSessionId, (session) => ({
        ...session,
        messages: insertMessage(session.messages, {
          kind: AgentMessageKind.UserPrompt,
          id: toPendingAgentMessageId({
            agentSessionId: session.id,
            requestId: action.requestId,
          }),
          ordinal: PENDING_MESSAGE_ORDINAL,
          text: action.text,
          isPending: true,
        }),
        title:
          session.title === WORKBENCH_DEFAULT_SESSION_TITLE
            ? deriveSessionTitle(action.text)
            : session.title,
        status: AgentSessionStatus.Running,
        lastError: null,
        draft: EMPTY_DRAFT,
      }));

    case AgentSessionDispatchKind.InterruptSent:
      return withSession(view, action.agentSessionId, (session) =>
        session.isInterrupting ? session : { ...session, isInterrupting: true },
      );

    case AgentSessionDispatchKind.DraftChanged:
      return withSession(view, action.agentSessionId, (session) => {
        if (session.draft.text === action.text) return session;

        return {
          ...session,
          draft: {
            ...session.draft,
            text: action.text,
            composeStartedAt:
              action.text === ""
                ? null
                : (session.draft.composeStartedAt ?? action.at),
            pastedCharCount:
              action.text === "" ? 0 : session.draft.pastedCharCount,
          },
        };
      });

    case AgentSessionDispatchKind.DraftPasted:
      return withSession(view, action.agentSessionId, (session) => ({
        ...session,
        draft: {
          ...session.draft,
          pastedCharCount: session.draft.pastedCharCount + action.charCount,
        },
      }));

    case AgentSessionDispatchKind.HistoryRequested:
      return withSession(view, action.agentSessionId, (session) =>
        session.historyStatus === AgentHistoryStatus.Loading
          ? session
          : { ...session, historyStatus: AgentHistoryStatus.Loading },
      );

    // Folded oldest first so a tool result lands on a card the same page already
    // put on screen, exactly as the live stream would have ordered them.
    case AgentSessionDispatchKind.HistoryLoaded:
      return withSession(view, action.agentSessionId, (session) => {
        const rows = [...action.page.entries].reverse();
        const merged = rows.reduce(applyHistoryRow, session);
        const oldest = rows[0]?.ordinal ?? null;

        return {
          ...merged,
          oldestLoadedOrdinal:
            oldest === null
              ? session.oldestLoadedOrdinal
              : Math.min(oldest, session.oldestLoadedOrdinal ?? oldest),
          historyStatus:
            action.page.nextBeforeOrdinal === null
              ? AgentHistoryStatus.Complete
              : AgentHistoryStatus.Idle,
        };
      });

    case AgentSessionDispatchKind.HistoryFailed:
      return withSession(view, action.agentSessionId, (session) =>
        session.historyStatus === AgentHistoryStatus.Failed
          ? session
          : { ...session, historyStatus: AgentHistoryStatus.Failed },
      );
  }
}
