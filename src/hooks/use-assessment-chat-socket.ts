"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  listAssessmentChatThreadsAction,
  loadAssessmentChatThreadAction,
  mintAssessmentChatAccessAction,
} from "@/app/org/[orgSlug]/actions";
import {
  RECRUITER_CHAT_DEFAULT_THREAD_TITLE,
  RECRUITER_CHAT_PROTOCOL_VERSION,
  RECRUITER_CHAT_TURN_WATCHDOG_MS,
  RECRUITER_CHAT_WS_RECONNECT_BASE_MS,
  RECRUITER_CHAT_WS_RECONNECT_JITTER_RATIO,
  RECRUITER_CHAT_WS_RECONNECT_MAX_MS,
} from "@/lib/constants/recruiter-chat";
import {
  AssessmentChatConnectionStatus,
  AssessmentChatDispatchKind,
  RecruiterChatClientFrameKind,
  RecruiterChatCloseCode,
  RecruiterChatServerFrameKind,
} from "@/lib/enums/recruiter-chat";
import { assessmentChatServerFrameSchema } from "@/lib/schemas";
import type { AssessmentChatClientFrame } from "@/lib/schemas";
import type {
  AssessmentChatSocketHandle,
  AssessmentChatThreadSummary,
  UseAssessmentChatSocketInput,
} from "@/lib/types/recruiter-chat";
import { useAssessmentChatStore } from "@/stores/assessment-chat-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// Null while the hook is idle; a set target is the one thread the socket holds.
// A null `threadId` asks the server to open a fresh thread on connect.
type ChatTarget = { threadId: string | null };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The server frame a socket sent, or null when it was not even JSON. */
function parseFrame(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

/** Append the minted token to the socket URL the mint action returned. */
function toSocketUrl(wsUrl: string, token: string): string {
  const url = new URL(wsUrl);
  url.searchParams.set("token", token);
  return url.toString();
}

// Full jitter on the ceiling side only, so many tabs woken at once do not all
// reconnect in the same millisecond.
/** How long to wait before the next reconnect attempt. */
function toReconnectDelayMs(attempt: number): number {
  const backoff = Math.min(
    RECRUITER_CHAT_WS_RECONNECT_BASE_MS * 2 ** attempt,
    RECRUITER_CHAT_WS_RECONNECT_MAX_MS,
  );
  return backoff * (1 + Math.random() * RECRUITER_CHAT_WS_RECONNECT_JITTER_RATIO);
}

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Every server frame is validated before it is folded: a socket is untrusted input
// like any other, and a malformed frame must never advance the replay clock.
/** Hold one chat socket open for the targeted thread, folding its frames into the store. */
export function useAssessmentChatSocket({
  organizationId,
  assessmentId,
}: UseAssessmentChatSocketInput): AssessmentChatSocketHandle {
  const dispatch = useAssessmentChatStore((state) => state.dispatch);
  const isTurnActive = useAssessmentChatStore((state) => state.isTurnActive);
  // Advances on every folded server frame, so keying the watchdog on it resets the
  // timer whenever the turn shows any sign of life.
  const lastSeq = useAssessmentChatStore((state) => state.lastSeq);

  const [target, setTarget] = useState<ChatTarget | null>(null);
  const [threads, setThreads] = useState<AssessmentChatThreadSummary[]>([]);

  // The live socket, so `sendMessage`/`cancel` stay stable while the socket under
  // them is replaced by a reconnect.
  const socketRef = useRef<WebSocket | null>(null);

  const send = useCallback((frame: AssessmentChatClientFrame): void => {
    const socket = socketRef.current;
    if (socket === null || socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify(frame));
  }, []);

  const refreshThreads = useCallback(async (): Promise<
    AssessmentChatThreadSummary[]
  > => {
    const result = await listAssessmentChatThreadsAction({
      organizationId,
      assessmentId,
    });
    if (!result.ok) return [];
    setThreads(result.data);
    return result.data;
  }, [organizationId, assessmentId]);

  // The external system is the WebSocket and its reconnect timer, re-established
  // whenever the targeted thread changes.
  useEffect(() => {
    if (target === null) return;

    let isCancelled = false;
    let attempt = 0;
    let didLoadHistory = false;
    let resolvedThreadId = target.threadId;
    let socket: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    function scheduleReconnect(): void {
      if (isCancelled) return;
      attempt += 1;
      retryTimer = setTimeout(() => void connect(), toReconnectDelayMs(attempt));
    }

    // A brand-new thread has no rows to load, so the reducer is seeded with the
    // resolved id and an empty history rather than a database read.
    async function loadHistory(threadId: string): Promise<void> {
      if (target === null || target.threadId === null) {
        dispatch({
          kind: AssessmentChatDispatchKind.ThreadLoaded,
          thread: {
            threadId,
            title: RECRUITER_CHAT_DEFAULT_THREAD_TITLE,
            messages: [],
          },
        });
        return;
      }
      const loaded = await loadAssessmentChatThreadAction({
        organizationId,
        assessmentId,
        threadId,
      });
      if (isCancelled || !loaded.ok) return;
      dispatch({
        kind: AssessmentChatDispatchKind.ThreadLoaded,
        thread: loaded.data,
      });
    }

    function handleMessage(raw: string): void {
      const parsed = assessmentChatServerFrameSchema.safeParse(parseFrame(raw));
      if (!parsed.success) return;

      // A gap means the client's last seq fell out of the server ring; the only
      // recovery is to reload the thread from the database it is persisted to.
      if (parsed.data.kind === RecruiterChatServerFrameKind.ReplayGap) {
        if (resolvedThreadId !== null) void loadHistory(resolvedThreadId);
        return;
      }

      // A failed turn is the one frame worth a client log line: it carries the real
      // provider/model/status reason the server diagnosed, invisible otherwise.
      if (parsed.data.kind === RecruiterChatServerFrameKind.Failed) {
        console.error(
          `[assessment-chat] turn failed: ${parsed.data.message}`,
        );
      }

      dispatch({
        kind: AssessmentChatDispatchKind.ServerFrame,
        frame: parsed.data,
      });

      // A finished turn changes a thread's title and last-activity, so the switcher
      // is refreshed once the assistant's answer completes.
      if (parsed.data.kind === RecruiterChatServerFrameKind.Done) {
        void refreshThreads();
      }
    }

    async function connect(): Promise<void> {
      if (isCancelled) return;

      dispatch({
        kind: AssessmentChatDispatchKind.ConnectionChanged,
        connection:
          attempt === 0
            ? AssessmentChatConnectionStatus.Connecting
            : AssessmentChatConnectionStatus.Reconnecting,
      });

      // Minted on every connect: the ten-minute token usually outlives only the
      // first attempt, and a reconnect re-scopes to the resolved thread, never a new one.
      const access = await mintAssessmentChatAccessAction({
        organizationId,
        assessmentId,
        threadId: resolvedThreadId,
      });
      if (isCancelled) return;
      if (!access.ok) {
        scheduleReconnect();
        return;
      }
      resolvedThreadId = access.data.threadId;

      if (!didLoadHistory) {
        didLoadHistory = true;
        await loadHistory(access.data.threadId);
        if (isCancelled) return;
      }

      const openedSocket = new WebSocket(
        toSocketUrl(access.data.wsUrl, access.data.token),
      );
      socket = openedSocket;
      socketRef.current = openedSocket;

      openedSocket.onopen = () => {
        attempt = 0;
        dispatch({
          kind: AssessmentChatDispatchKind.ConnectionChanged,
          connection: AssessmentChatConnectionStatus.Open,
        });
        openedSocket.send(
          JSON.stringify({
            v: RECRUITER_CHAT_PROTOCOL_VERSION,
            kind: RecruiterChatClientFrameKind.Attach,
            lastSeq: useAssessmentChatStore.getState().lastSeq,
          }),
        );
      };

      openedSocket.onmessage = (event: MessageEvent<string>) => {
        handleMessage(event.data);
      };

      openedSocket.onclose = (event) => {
        socketRef.current = null;
        if (isCancelled) return;

        // Forbidden and NotFound are answers, not interruptions: the token is for
        // another thread or the thread is gone, so retrying would only repeat them.
        if (
          event.code === RecruiterChatCloseCode.Forbidden ||
          event.code === RecruiterChatCloseCode.NotFound
        ) {
          dispatch({
            kind: AssessmentChatDispatchKind.ConnectionChanged,
            connection: AssessmentChatConnectionStatus.Closed,
          });
          return;
        }

        dispatch({
          kind: AssessmentChatDispatchKind.ConnectionChanged,
          connection: AssessmentChatConnectionStatus.Reconnecting,
        });
        scheduleReconnect();
      };
    }

    void connect();

    return () => {
      isCancelled = true;
      if (retryTimer !== null) clearTimeout(retryTimer);
      socketRef.current = null;
      socket?.close();
    };
  }, [organizationId, assessmentId, target, dispatch, refreshThreads]);

  // The external system is a timer guarding a live turn: if the socket streams
  // nothing for the whole window (a hung provider, a dead server), fail the turn
  // locally so the recruiter gets a retry instead of an endless spinner.
  useEffect(() => {
    if (!isTurnActive) return;
    const watchdog = setTimeout(() => {
      console.error("[assessment-chat] turn watchdog fired with no server frame");
      dispatch({
        kind: AssessmentChatDispatchKind.TurnTimedOut,
        message: "The assistant stopped responding. Try again.",
      });
    }, RECRUITER_CHAT_TURN_WATCHDOG_MS);
    return () => clearTimeout(watchdog);
  }, [isTurnActive, lastSeq, dispatch]);

  const sendMessage = useCallback(
    (text: string): void => {
      const trimmed = text.trim();
      if (trimmed.length === 0) return;
      dispatch({ kind: AssessmentChatDispatchKind.UserMessageSent, text: trimmed });
      send({
        v: RECRUITER_CHAT_PROTOCOL_VERSION,
        kind: RecruiterChatClientFrameKind.UserMessage,
        text: trimmed,
      });
    },
    [dispatch, send],
  );

  const cancel = useCallback((): void => {
    send({
      v: RECRUITER_CHAT_PROTOCOL_VERSION,
      kind: RecruiterChatClientFrameKind.Cancel,
    });
  }, [send]);

  const openThread = useCallback(
    (threadId: string | null): void => {
      setTarget({ threadId });
    },
    [],
  );

  return useMemo(
    () => ({ threads, openThread, sendMessage, cancel, refreshThreads }),
    [threads, openThread, sendMessage, cancel, refreshThreads],
  );
}
