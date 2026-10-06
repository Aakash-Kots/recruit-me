import { WORKBENCH_PROTOCOL_VERSION } from "@/lib/constants/workbench";
import {
  ControlClientFrameKind,
  ControlServerFrameKind,
  WorkbenchChannel,
} from "@/lib/enums/workbench";
import { workbenchClientFrameSchema } from "@/lib/schemas";
import type { FsChannel } from "../fs/fs-channel.ts";
import type { TerminalChannel } from "../pty/terminal-channel.ts";
import type { WorktreeManager } from "../worktree/worktree-manager.ts";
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
  worktrees: WorktreeManager;
  fs: FsChannel;
};

type PublishErrorInput = {
  broadcaster: Broadcaster;
  requestId: string | null;
  code: string;
  message: string;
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

function publishError({
  broadcaster,
  requestId,
  code,
  message,
}: PublishErrorInput): void {
  broadcaster.publish(CONTROL_CHANNEL_REF, (seq) => ({
    v: WORKBENCH_PROTOCOL_VERSION,
    channel: WorkbenchChannel.Control,
    seq,
    kind: ControlServerFrameKind.Error,
    payload: { requestId, code, message },
  }));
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
  worktrees,
  fs,
}: RouteClientFrameInput): void {
  const parsed = workbenchClientFrameSchema.safeParse(parseFrame(raw));
  if (!parsed.success) {
    publishError({
      broadcaster,
      requestId: null,
      code: MALFORMED_FRAME_CODE,
      message: "The frame could not be read",
    });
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
          // The page driver is claimed on the Control attach itself, so a
          // reconnecting driver reasserts its seat in the same round-trip.
          if (frame.payload.channel === WorkbenchChannel.Control) {
            worktrees.handleControlAttach({
              socket,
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
      }
      return;

    // A missing arm here compiles and silently does nothing, since this returns
    // `void` — the reason every channel is written out rather than defaulted.
    case WorkbenchChannel.Terminal:
      terminals.handleClientFrame({ socket, frame });
      return;

    case WorkbenchChannel.Fs:
      fs.handleClientFrame({ socket, frame });
      return;
  }
}
