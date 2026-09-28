"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { refreshAssessmentWorkbenchAccess } from "@/app/dashboard/actions";
import {
  WORKBENCH_PROTOCOL_VERSION,
  WORKBENCH_WS_CLOSE_FORBIDDEN,
  WORKBENCH_WS_RECONNECT_BASE_MS,
  WORKBENCH_WS_RECONNECT_JITTER_RATIO,
  WORKBENCH_WS_RECONNECT_MAX_MS,
} from "@/lib/constants/workbench";
import {
  AgentSessionDispatchKind,
  ControlClientFrameKind,
  SandboxPurpose,
  WorkbenchChannel,
  WorkbenchDispatchKind,
} from "@/lib/enums/workbench";
import { toWorkbenchChannelKey } from "@/lib/helpers/workbench/to-workbench-channel-key";
import type { WorkbenchClientFrame, WorkbenchServerFrame } from "@/lib/schemas";
import { workbenchServerFrameSchema } from "@/lib/schemas";
import type {
  WorkbenchChannelAttachment,
  WorkbenchChannelRef,
  WorkbenchChannelSubscription,
  WorkbenchSocketHandle,
} from "@/lib/types/workbench";
import { useAgentSessionsStore } from "@/stores/agent-sessions-store";
import { useWorkbenchStore } from "@/stores/workbench-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseWorkbenchSocketInput = {
  assessmentId: string;
  /** Null leaves the hook idle; a new daemon means a new sandbox and a new socket. */
  daemonUrl: string | null;
  /** The token minted when the workbench was opened; refreshes replace it. */
  accessToken: string | null;
  /** Which of the candidate's sandboxes the socket's refreshed tokens are for. */
  purpose: SandboxPurpose;
};

type ToAttachFrameInput = {
  channelRef: WorkbenchChannelRef;
  claimDriver: boolean;
  lastSeq: number | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SOCKET_PATH = "/ws";

const CONTROL_CHANNEL_REF: WorkbenchChannelRef = {
  channel: WorkbenchChannel.Control,
  channelId: null,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The frame a daemon sent, or null when it was not even JSON. */
function parseFrame(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

/** Turn the daemon's public origin into the socket URL, token and all. */
function toSocketUrl(daemonUrl: string, token: string): string {
  const url = new URL(SOCKET_PATH, daemonUrl);
  url.protocol = url.protocol === "http:" ? "ws:" : "wss:";
  url.searchParams.set("token", token);

  return url.toString();
}

// Full jitter on the ceiling side only, so a tab that woke up with fifty others
// does not reconnect them all in the same millisecond.
/** How long to wait before the next reconnect attempt. */
function toReconnectDelayMs(attempt: number): number {
  const backoff = Math.min(
    WORKBENCH_WS_RECONNECT_BASE_MS * 2 ** attempt,
    WORKBENCH_WS_RECONNECT_MAX_MS,
  );

  return backoff * (1 + Math.random() * WORKBENCH_WS_RECONNECT_JITTER_RATIO);
}

/** The `attach` one channel re-subscribes with; always sent on the control channel. */
function toAttachFrame({
  channelRef,
  claimDriver,
  lastSeq,
}: ToAttachFrameInput): WorkbenchClientFrame {
  const key = toWorkbenchChannelKey(channelRef);

  return {
    v: WORKBENCH_PROTOCOL_VERSION,
    channel: WorkbenchChannel.Control,
    requestId: `attach-${key}-${Date.now()}`,
    kind: ControlClientFrameKind.Attach,
    payload: { ...channelRef, lastSeq, claimDriver },
  };
}

// The control arm carries no `channelId` property at all, so the ref cannot be
// read off the union without narrowing it first.
/** Which ring a server frame belongs to, as the key maps and listeners see it. */
function toServerFrameChannelRef(
  frame: WorkbenchServerFrame,
): WorkbenchChannelRef {
  switch (frame.channel) {
    case WorkbenchChannel.Control:
      return CONTROL_CHANNEL_REF;
    case WorkbenchChannel.Terminal:
    case WorkbenchChannel.Agent:
    case WorkbenchChannel.Fs:
      return { channel: frame.channel, channelId: frame.channelId };
  }
}

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Every frame is parsed rather than trusted: the daemon runs inside a sandbox
// the candidate has a shell on, so its output is untrusted input like any other.
/** Hold one socket open to the workbench daemon, folding its frames into the store. */
export function useWorkbenchSocket({
  assessmentId,
  daemonUrl,
  accessToken,
  purpose,
}: UseWorkbenchSocketInput): WorkbenchSocketHandle {
  const dispatch = useWorkbenchStore((state) => state.dispatch);
  const agentDispatch = useAgentSessionsStore((state) => state.dispatch);

  // In a ref rather than a dependency: a refreshed token must not tear down the
  // socket it was minted to keep alive.
  const accessTokenRef = useRef(accessToken);
  useEffect(() => {
    if (accessToken !== null) accessTokenRef.current = accessToken;
  }, [accessToken]);

  // The last `seq` rendered per channel, which is what a reconnect re-attaches with.
  const lastSeqRef = useRef(new Map<string, number>());

  // The live socket, so `send` stays stable while the socket under it is replaced.
  const socketRef = useRef<WebSocket | null>(null);

  // Seeded with `control`, which the hook owns; every other channel registers itself.
  // Control and terminal attachments never claim the seat — only the agent channel does.
  const attachmentsRef = useRef(
    new Map<string, WorkbenchChannelAttachment>([
      [
        toWorkbenchChannelKey(CONTROL_CHANNEL_REF),
        { channelRef: CONTROL_CHANNEL_REF, claimDriver: false },
      ],
    ]),
  );
  const frameListenersRef = useRef(
    new Map<string, (frame: WorkbenchServerFrame) => void>(),
  );

  // Everything mutable it reads is a ref, so this identity survives every
  // reconnect — which is what keeps a session effect from re-opening its PTY.
  const send = useCallback((frame: WorkbenchClientFrame): void => {
    const socket = socketRef.current;
    if (socket === null || socket.readyState !== WebSocket.OPEN) return;

    socket.send(JSON.stringify(frame));
  }, []);

  const subscribeChannel = useCallback(
    ({
      channelRef,
      claimDriver,
      onFrame,
    }: WorkbenchChannelSubscription): (() => void) => {
      const key = toWorkbenchChannelKey(channelRef);
      attachmentsRef.current.set(key, { channelRef, claimDriver });
      if (onFrame !== undefined) frameListenersRef.current.set(key, onFrame);

      send(
        toAttachFrame({
          channelRef,
          claimDriver,
          lastSeq: lastSeqRef.current.get(key) ?? null,
        }),
      );

      // `lastSeq` is deliberately kept: the same worktree's terminal resumes
      // where it left off rather than replaying what it already rendered.
      return () => {
        attachmentsRef.current.delete(key);
        frameListenersRef.current.delete(key);
      };
    },
    [send],
  );

  // Remembered before it is sent, so the reconnect after a takeover re-attaches
  // as the driver rather than quietly handing the seat back.
  const attachChannel = useCallback(
    ({ channelRef, claimDriver }: WorkbenchChannelAttachment): void => {
      const key = toWorkbenchChannelKey(channelRef);
      attachmentsRef.current.set(key, { channelRef, claimDriver });

      send(
        toAttachFrame({
          channelRef,
          claimDriver,
          lastSeq: lastSeqRef.current.get(key) ?? null,
        }),
      );
    },
    [send],
  );

  // The external system is the WebSocket and its reconnect timer.
  useEffect(() => {
    if (daemonUrl === null) return;

    const lastSeqs = lastSeqRef.current;
    const attachments = attachmentsRef.current;
    const frameListeners = frameListenersRef.current;
    let isCancelled = false;
    let attempt = 0;
    let socket: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    function scheduleReconnect(): void {
      if (isCancelled) return;

      attempt += 1;
      retryTimer = setTimeout(() => void connect(), toReconnectDelayMs(attempt));
    }

    // Re-attaching from the last rendered `seq` is the whole reconnect protocol:
    // the daemon replays what was missed, or says it cannot. Written to the
    // socket directly because `onopen` runs before `socketRef` is observed.
    function sendAttachments(openSocket: WebSocket): void {
      for (const [key, { channelRef, claimDriver }] of attachments) {
        openSocket.send(
          JSON.stringify(
            toAttachFrame({
              channelRef,
              claimDriver,
              lastSeq: lastSeqs.get(key) ?? null,
            }),
          ),
        );
      }
    }

    function handleMessage(raw: string): void {
      const parsed = workbenchServerFrameSchema.safeParse(parseFrame(raw));
      if (!parsed.success) return;

      const key = toWorkbenchChannelKey(toServerFrameChannelRef(parsed.data));
      lastSeqs.set(key, parsed.data.seq);

      // Ahead of the dispatch on purpose: a terminal paints in the task the
      // frame arrived in rather than waiting on a React commit.
      frameListeners.get(key)?.(parsed.data);

      dispatch({ kind: WorkbenchDispatchKind.ServerFrame, frame: parsed.data });

      // Every frame, not just the agent channel's: a refused prompt and a replay
      // gap both arrive on `control`, which the shell's one listener already owns.
      agentDispatch({
        kind: AgentSessionDispatchKind.ServerFrame,
        frame: parsed.data,
      });
    }

    async function connect(): Promise<void> {
      if (isCancelled || daemonUrl === null) return;

      dispatch({ kind: WorkbenchDispatchKind.SocketConnecting, attempt });

      // A first connect uses the token the open already minted; a reconnect is
      // usually past its ten-minute TTL, so it always asks for a new one.
      if (attempt > 0) {
        const refreshed = await refreshAssessmentWorkbenchAccess({
          assessmentId,
          purpose,
        });
        if (isCancelled) return;

        if (!refreshed.ok) {
          scheduleReconnect();
          return;
        }

        accessTokenRef.current = refreshed.data.accessToken;
      }

      const token = accessTokenRef.current;
      if (token === null) {
        scheduleReconnect();
        return;
      }

      const openedSocket = new WebSocket(toSocketUrl(daemonUrl, token));
      socket = openedSocket;
      socketRef.current = openedSocket;

      openedSocket.onopen = () => {
        attempt = 0;
        dispatch({ kind: WorkbenchDispatchKind.SocketOpened });
        sendAttachments(openedSocket);
      };

      openedSocket.onmessage = (event: MessageEvent<string>) => {
        handleMessage(event.data);
      };

      openedSocket.onclose = (event) => {
        socketRef.current = null;
        if (isCancelled) return;

        dispatch({
          kind: WorkbenchDispatchKind.SocketClosed,
          code: event.code,
          reason: event.reason === "" ? null : event.reason,
        });

        // The one close that is an answer rather than an interruption.
        if (event.code === WORKBENCH_WS_CLOSE_FORBIDDEN) return;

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
  }, [agentDispatch, assessmentId, daemonUrl, dispatch, purpose]);

  return useMemo(
    () => ({ send, subscribeChannel, attachChannel }),
    [send, subscribeChannel, attachChannel],
  );
}
