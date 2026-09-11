"use client";

import { useEffect, useRef } from "react";
import { refreshAssessmentWorkbenchAccess } from "@/app/dashboard/actions";
import {
  WORKBENCH_PROTOCOL_VERSION,
  WORKBENCH_WS_CLOSE_FORBIDDEN,
  WORKBENCH_WS_RECONNECT_BASE_MS,
  WORKBENCH_WS_RECONNECT_JITTER_RATIO,
  WORKBENCH_WS_RECONNECT_MAX_MS,
} from "@/lib/constants/workbench";
import {
  ControlClientFrameKind,
  WorkbenchChannel,
  WorkbenchDispatchKind,
} from "@/lib/enums/workbench";
import { toWorkbenchChannelKey } from "@/lib/helpers/workbench/to-workbench-channel-key";
import { workbenchServerFrameSchema } from "@/lib/schemas";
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
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SOCKET_PATH = "/ws";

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
}: UseWorkbenchSocketInput): void {
  const dispatch = useWorkbenchStore((state) => state.dispatch);

  // In a ref rather than a dependency: a refreshed token must not tear down the
  // socket it was minted to keep alive.
  const accessTokenRef = useRef(accessToken);
  useEffect(() => {
    if (accessToken !== null) accessTokenRef.current = accessToken;
  }, [accessToken]);

  // The last `seq` rendered per channel, which is what a reconnect re-attaches with.
  const lastSeqRef = useRef(new Map<string, number>());

  // The external system is the WebSocket and its reconnect timer.
  useEffect(() => {
    if (daemonUrl === null) return;

    const attachments = lastSeqRef.current;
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
    // the daemon replays what was missed, or says it cannot.
    function sendAttachments(openSocket: WebSocket): void {
      const channels: readonly WorkbenchChannel[] = [WorkbenchChannel.Control];

      for (const channel of channels) {
        const key = toWorkbenchChannelKey({ channel, channelId: null });
        openSocket.send(
          JSON.stringify({
            v: WORKBENCH_PROTOCOL_VERSION,
            channel: WorkbenchChannel.Control,
            requestId: `attach-${key}-${Date.now()}`,
            kind: ControlClientFrameKind.Attach,
            payload: { channel, channelId: null, lastSeq: attachments.get(key) ?? null },
          }),
        );
      }
    }

    function handleMessage(raw: string): void {
      const parsed = workbenchServerFrameSchema.safeParse(parseFrame(raw));
      if (!parsed.success) return;

      // Only `control` exists so far, and it is the one channel with no id.
      const key = toWorkbenchChannelKey({
        channel: parsed.data.channel,
        channelId: null,
      });
      attachments.set(key, parsed.data.seq);

      dispatch({ kind: WorkbenchDispatchKind.ServerFrame, frame: parsed.data });
    }

    async function connect(): Promise<void> {
      if (isCancelled || daemonUrl === null) return;

      dispatch({ kind: WorkbenchDispatchKind.SocketConnecting, attempt });

      // A first connect uses the token the open already minted; a reconnect is
      // usually past its ten-minute TTL, so it always asks for a new one.
      if (attempt > 0) {
        const refreshed = await refreshAssessmentWorkbenchAccess({ assessmentId });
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

      openedSocket.onopen = () => {
        attempt = 0;
        dispatch({ kind: WorkbenchDispatchKind.SocketOpened });
        sendAttachments(openedSocket);
      };

      openedSocket.onmessage = (event: MessageEvent<string>) => {
        handleMessage(event.data);
      };

      openedSocket.onclose = (event) => {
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
      socket?.close();
    };
  }, [assessmentId, daemonUrl, dispatch]);
}
