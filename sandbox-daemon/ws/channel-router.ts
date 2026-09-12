import {
  WORKBENCH_PROTOCOL_VERSION,
  WORKBENCH_SETUP_TOKEN_CHANNEL_ID,
} from "@/lib/constants/workbench";
import {
  ControlClientFrameKind,
  ControlServerFrameKind,
  WorkbenchChannel,
} from "@/lib/enums/workbench";
import { workbenchClientFrameSchema } from "@/lib/schemas";
import type { AgentChannel } from "../agent/agent-channel.ts";
import type { SetupTokenFlow } from "../agent-credential/setup-token-flow.ts";
import type { TerminalChannel } from "../pty/terminal-channel.ts";
import { CONTROL_CHANNEL_REF, type Broadcaster } from "./broadcast.ts";
import type { WorkbenchSocket } from "./connection.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RouteClientFrameInput = {
  socket: WorkbenchSocket;
  raw: string;
  broadcaster: Broadcaster;
  terminals: TerminalChannel;
  agents: AgentChannel;
  setupToken: SetupTokenFlow;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MALFORMED_FRAME_CODE = "MALFORMED_FRAME";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function parseFrame(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

// /////////////////////////////////////////////
/* Router */
// /////////////////////////////////////////////

// A malformed frame is answered and dropped rather than thrown on: the socket
// is a candidate's browser, and one bad message must not take the daemon down.
/** Validate one client frame and dispatch it to the channel it names. */
export function routeClientFrame({
  socket,
  raw,
  broadcaster,
  terminals,
  agents,
  setupToken,
}: RouteClientFrameInput): void {
  const parsed = workbenchClientFrameSchema.safeParse(parseFrame(raw));
  if (!parsed.success) {
    broadcaster.publish(CONTROL_CHANNEL_REF, (seq) => ({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Control,
      seq,
      kind: ControlServerFrameKind.Error,
      payload: {
        requestId: null,
        code: MALFORMED_FRAME_CODE,
        message: "The frame could not be read",
      },
    }));
    return;
  }

  const frame = parsed.data;
  switch (frame.channel) {
    case WorkbenchChannel.Control:
      switch (frame.kind) {
        case ControlClientFrameKind.Attach: {
          broadcaster.attachChannel({
            socket,
            ref: {
              channel: frame.payload.channel,
              channelId: frame.payload.channelId,
            },
            lastSeq: frame.payload.lastSeq,
          });
          // Replay makes the socket current; the driver claim rides the same
          // attach so a reconnecting driver reasserts its role in one round-trip.
          if (
            frame.payload.channel === WorkbenchChannel.Agent &&
            frame.payload.channelId !== null
          ) {
            agents.handleControlAttach({
              socket,
              agentSessionId: frame.payload.channelId,
              requestId: frame.requestId,
              claimDriver: frame.payload.claimDriver,
            });
          }
          return;
        }

        // An application-level keepalive during a long idle, distinct from the
        // protocol ping: it is proof the tab is still there.
        case ControlClientFrameKind.Heartbeat:
          socket.data.lastPongAt = Date.now();
          return;

        // Drives `claude setup-token` in its own PTY on the reserved channel.
        case ControlClientFrameKind.ClaudeConnectStart:
          setupToken.connect();
          return;

        // The at-rest revoke already ran; drop the live token without a reopen.
        case ControlClientFrameKind.ClaudeDisconnect:
          setupToken.disconnect();
          return;
      }

    // A missing arm here compiles and silently does nothing, since this returns
    // `void` — the reason every channel is written out rather than defaulted.
    case WorkbenchChannel.Terminal:
      // The setup-token PTY rides its own reserved channel, so its frames go to
      // the exchange rather than the shell manager that owns worktree ids.
      if (frame.channelId === WORKBENCH_SETUP_TOKEN_CHANNEL_ID) {
        setupToken.handleTerminalFrame({ socket, frame });
        return;
      }

      terminals.handleClientFrame({ socket, frame });
      return;

    case WorkbenchChannel.Agent:
      agents.handleClientFrame({ socket, frame });
      return;
  }
}
