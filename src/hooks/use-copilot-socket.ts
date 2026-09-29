"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  loadCopilotThreadAction,
  mintCopilotAccessAction,
} from "@/app/org/[orgSlug]/actions";
import {
  COPILOT_PROTOCOL_VERSION,
  COPILOT_RECONNECT_MAX_ATTEMPTS,
  COPILOT_TURN_WATCHDOG_MS,
  COPILOT_WS_RECONNECT_BASE_MS,
  COPILOT_WS_RECONNECT_JITTER_RATIO,
  COPILOT_WS_RECONNECT_MAX_MS,
} from "@/lib/constants/copilot";
import {
  CopilotAccessFailure,
  type CopilotActionDecision,
  CopilotActionStatus,
  CopilotClientFrameKind,
  CopilotCloseCode,
  CopilotConnectionStatus,
  CopilotDispatchKind,
  CopilotServerFrameKind,
} from "@/lib/enums/copilot";
import { classifyCopilotAccessFailure } from "@/lib/helpers/copilot/classify-copilot-access-failure";
import {
  EMPTY_COPILOT_STATE,
  reduceCopilot,
} from "@/lib/helpers/copilot/reduce-copilot";
import { buildCopilotThreadRoute } from "@/lib/helpers/routes/build-org-route";
import { copilotServerFrameSchema } from "@/lib/schemas";
import type {
  CopilotClientFrame,
  CopilotEntity,
  CopilotServerFrame,
} from "@/lib/schemas";
import type {
  CopilotConnectionClosure,
  CopilotSocketHandle,
  CopilotState,
  LoadedCopilotThread,
  UseCopilotSocketInput,
} from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const RETRIES_EXHAUSTED_REASON =
  "Lost the connection to Copilot. Check your network and reconnect.";

const FORBIDDEN_REASON = "You no longer have access to this workspace.";

const NOT_FOUND_REASON = "This chat no longer exists or is not yours to open.";

const WATCHDOG_REASON = "Copilot stopped responding. Try again.";

const DECISION_OFFLINE_REASON =
  "Copilot is not connected, so nothing was sent. Try again once it reconnects.";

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
    COPILOT_WS_RECONNECT_BASE_MS * 2 ** attempt,
    COPILOT_WS_RECONNECT_MAX_MS,
  );
  return backoff * (1 + Math.random() * COPILOT_WS_RECONNECT_JITTER_RATIO);
}

/** Seed the reducer from the thread the server page loaded, or empty for a new chat. */
function toInitialState(initialThread: LoadedCopilotThread | null): CopilotState {
  return initialThread === null
    ? EMPTY_COPILOT_STATE
    : reduceCopilot(EMPTY_COPILOT_STATE, {
        kind: CopilotDispatchKind.ThreadLoaded,
        thread: initialThread,
      });
}

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// A new chat opens no socket until its first send, so visiting the page never
// leaves an empty thread behind; every server frame is validated before it folds.
/** Hold the copilot socket for one thread, folding its frames into reducer state. */
export function useCopilotSocket({
  organizationId,
  orgSlug,
  initialThread,
}: UseCopilotSocketInput): CopilotSocketHandle {
  const router = useRouter();
  const [state, dispatch] = useReducer(
    reduceCopilot,
    initialThread,
    toInitialState,
  );

  // Null until there is a socket to hold; bumped to force a fresh connect loop.
  const [connectGeneration, setConnectGeneration] = useState<number | null>(
    initialThread === null ? null : 0,
  );

  // Refs, so `sendMessage`/`cancel` stay stable while the socket under them is
  // replaced by a reconnect, and the socket callbacks read the latest values.
  const threadIdRef = useRef<string | null>(initialThread?.threadId ?? null);
  const socketRef = useRef<WebSocket | null>(null);
  const pendingFrameRef = useRef<CopilotClientFrame | null>(null);
  const lastSeqRef = useRef<number | null>(state.lastSeq);

  useEffect(() => {
    lastSeqRef.current = state.lastSeq;
  }, [state.lastSeq]);

  const reloadThread = useCallback(
    async (threadId: string): Promise<void> => {
      const loaded = await loadCopilotThreadAction({ organizationId, threadId });
      if (!loaded.ok) return;
      dispatch({ kind: CopilotDispatchKind.ThreadLoaded, thread: loaded.data });
    },
    [organizationId],
  );

  // The external system is the WebSocket and its reconnect timer, re-established
  // whenever the connect generation changes.
  useEffect(() => {
    if (connectGeneration === null) return;

    let isCancelled = false;
    let failures = 0;
    let socket: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let queuedFrames: CopilotServerFrame[] = [];
    let flushHandle: number | null = null;

    function flushFrames(): void {
      if (flushHandle !== null) cancelAnimationFrame(flushHandle);
      flushHandle = null;
      if (queuedFrames.length === 0) return;
      const frames = queuedFrames;
      queuedFrames = [];
      dispatch({ kind: CopilotDispatchKind.ServerFrames, frames });
    }

    // One render per painted frame however many deltas land in it. A hidden tab
    // paints nothing, so it folds each frame at once rather than wait on a paint.
    function queueFrame(frame: CopilotServerFrame): void {
      queuedFrames = [...queuedFrames, frame];
      if (document.visibilityState === "hidden") {
        flushFrames();
        return;
      }
      flushHandle ??= requestAnimationFrame(flushFrames);
    }

    // A tab hidden with frames still queued would hold them, and the watchdog
    // would then fail a turn that had in fact answered.
    function handleVisibilityChange(): void {
      if (document.visibilityState === "hidden") flushFrames();
    }
    document.addEventListener("visibilitychange", handleVisibilityChange);

    function giveUp(closure: CopilotConnectionClosure): void {
      pendingFrameRef.current = null;
      dispatch({ kind: CopilotDispatchKind.ConnectionClosed, closure });
    }

    // Bounded so a dead server ends in a Reconnect button, not an endless spinner.
    function retry(): void {
      if (isCancelled) return;
      failures += 1;
      if (failures >= COPILOT_RECONNECT_MAX_ATTEMPTS) {
        giveUp({ reason: RETRIES_EXHAUSTED_REASON, canReconnect: true });
        return;
      }
      dispatch({
        kind: CopilotDispatchKind.ConnectionChanged,
        connection: CopilotConnectionStatus.Reconnecting,
      });
      retryTimer = setTimeout(() => void connect(), toReconnectDelayMs(failures));
    }

    function handleMessage(raw: string): void {
      const parsed = copilotServerFrameSchema.safeParse(parseFrame(raw));
      if (!parsed.success) return;

      // A gap means the client's last seq fell out of the server ring; the only
      // recovery is to reload the thread from the database it is persisted to.
      if (parsed.data.kind === CopilotServerFrameKind.ReplayGap) {
        if (threadIdRef.current !== null) void reloadThread(threadIdRef.current);
        return;
      }

      // A failed turn is the one frame worth a client log line: it carries the real
      // provider/model/status reason the server diagnosed, invisible otherwise.
      if (parsed.data.kind === CopilotServerFrameKind.Failed) {
        console.error(`[copilot] turn failed: ${parsed.data.message}`);
      }

      // The write ran on the Hono server, which cannot refresh this router, so
      // the page and the workspace sidebar re-read here to pick up what changed.
      if (
        parsed.data.kind === CopilotServerFrameKind.ActionUpdated &&
        parsed.data.action.status === CopilotActionStatus.Confirmed
      ) {
        router.refresh();
      }

      // Only the deciding tab gets this, and the card itself just stops spinning.
      if (parsed.data.kind === CopilotServerFrameKind.ActionDecisionFailed) {
        toast.error(parsed.data.message);
      }

      queueFrame(parsed.data);
    }

    async function connect(): Promise<void> {
      if (isCancelled) return;

      dispatch({
        kind: CopilotDispatchKind.ConnectionChanged,
        connection:
          failures === 0
            ? CopilotConnectionStatus.Connecting
            : CopilotConnectionStatus.Reconnecting,
      });

      // Minted on every connect: the ten-minute token usually outlives only the
      // first attempt, and a reconnect re-scopes to the thread it already has.
      const access = await mintCopilotAccessAction({
        organizationId,
        threadId: threadIdRef.current,
      });
      if (isCancelled) return;
      if (!access.ok) {
        const failure = classifyCopilotAccessFailure(access.error.code);
        if (failure === CopilotAccessFailure.Permanent) {
          giveUp({ reason: access.error.message, canReconnect: false });
          return;
        }
        retry();
        return;
      }

      // The first mint created the thread: point the URL at it without a navigation,
      // so a reload lands on the same chat and the page never remounts mid-turn.
      if (threadIdRef.current === null) {
        threadIdRef.current = access.data.threadId;
        window.history.replaceState(
          null,
          "",
          buildCopilotThreadRoute({
            slug: orgSlug,
            threadId: access.data.threadId,
          }),
        );
      }

      const openedSocket = new WebSocket(
        toSocketUrl(access.data.wsUrl, access.data.token),
      );
      socket = openedSocket;
      socketRef.current = openedSocket;

      openedSocket.onopen = () => {
        failures = 0;
        dispatch({
          kind: CopilotDispatchKind.ConnectionChanged,
          connection: CopilotConnectionStatus.Open,
        });
        openedSocket.send(
          JSON.stringify({
            v: COPILOT_PROTOCOL_VERSION,
            kind: CopilotClientFrameKind.Attach,
            lastSeq: lastSeqRef.current,
          }),
        );
        const pending = pendingFrameRef.current;
        pendingFrameRef.current = null;
        if (pending !== null) openedSocket.send(JSON.stringify(pending));
      };

      openedSocket.onmessage = (event: MessageEvent<string>) => {
        handleMessage(event.data);
      };

      openedSocket.onclose = (event) => {
        socketRef.current = null;
        if (isCancelled) return;

        // Forbidden and NotFound are answers, not interruptions: retrying would only
        // repeat them, so only a new chat or another page can help.
        if (event.code === CopilotCloseCode.Forbidden) {
          giveUp({ reason: FORBIDDEN_REASON, canReconnect: false });
          return;
        }
        if (event.code === CopilotCloseCode.NotFound) {
          giveUp({ reason: NOT_FOUND_REASON, canReconnect: false });
          return;
        }
        retry();
      };
    }

    void connect();

    return () => {
      isCancelled = true;
      if (retryTimer !== null) clearTimeout(retryTimer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      flushFrames();
      socketRef.current = null;
      socket?.close();
    };
  }, [connectGeneration, organizationId, orgSlug, reloadThread, router]);

  // The external system is a timer guarding a live turn: if the socket streams
  // nothing for the whole window (a hung provider, a dead server), fail the turn
  // locally so the recruiter gets a retry instead of an endless spinner.
  useEffect(() => {
    if (!state.isTurnActive) return;
    const watchdog = setTimeout(() => {
      console.error("[copilot] turn watchdog fired with no server frame");
      dispatch({
        kind: CopilotDispatchKind.TurnTimedOut,
        message: WATCHDOG_REASON,
      });
    }, COPILOT_TURN_WATCHDOG_MS);
    return () => clearTimeout(watchdog);
  }, [state.isTurnActive, state.lastSeq]);

  // Queued rather than dropped while the socket is (re)connecting: the connect loop
  // flushes it right after `attach`, which is also how a new chat's first send lands.
  const sendMessage = useCallback(
    (text: string, focus: CopilotEntity[]): void => {
      const trimmed = text.trim();
      if (trimmed.length === 0) return;
      dispatch({
        kind: CopilotDispatchKind.UserMessageSent,
        text: trimmed,
        focus,
      });
      const frame: CopilotClientFrame = {
        v: COPILOT_PROTOCOL_VERSION,
        kind: CopilotClientFrameKind.UserMessage,
        text: trimmed,
        focus: focus.map((entity) => ({ kind: entity.kind, id: entity.id })),
      };
      const socket = socketRef.current;
      if (socket !== null && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify(frame));
        return;
      }
      pendingFrameRef.current = frame;
      setConnectGeneration((generation) => generation ?? 0);
    },
    [],
  );

  const cancel = useCallback((): void => {
    const socket = socketRef.current;
    if (socket === null || socket.readyState !== WebSocket.OPEN) return;
    socket.send(
      JSON.stringify({
        v: COPILOT_PROTOCOL_VERSION,
        kind: CopilotClientFrameKind.Cancel,
      }),
    );
  }, []);

  // With no thread yet (the first mint never landed), there is nothing to reload:
  // the hook goes back to waiting for the next send.
  const reconnect = useCallback((): void => {
    const threadId = threadIdRef.current;
    if (threadId === null) {
      setConnectGeneration(null);
      dispatch({
        kind: CopilotDispatchKind.ConnectionChanged,
        connection: CopilotConnectionStatus.Idle,
      });
      return;
    }
    void reloadThread(threadId).then(() =>
      setConnectGeneration((generation) => (generation ?? 0) + 1),
    );
  }, [reloadThread]);

  // Never queued like a prompt: a decision replayed after a reconnect could land on
  // a card the recruiter has since watched expire, so an offline click just says so.
  const decideAction = useCallback(
    (actionId: string, decision: CopilotActionDecision): void => {
      const socket = socketRef.current;
      if (socket === null || socket.readyState !== WebSocket.OPEN) {
        toast.error(DECISION_OFFLINE_REASON);
        return;
      }
      dispatch({
        kind: CopilotDispatchKind.ActionDecisionSent,
        actionId,
        decision,
      });
      const frame: CopilotClientFrame = {
        v: COPILOT_PROTOCOL_VERSION,
        kind: CopilotClientFrameKind.ActionDecision,
        actionId,
        decision,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      };
      socket.send(JSON.stringify(frame));
    },
    [],
  );

  return useMemo(
    () => ({ state, sendMessage, cancel, reconnect, decideAction }),
    [state, sendMessage, cancel, reconnect, decideAction],
  );
}
