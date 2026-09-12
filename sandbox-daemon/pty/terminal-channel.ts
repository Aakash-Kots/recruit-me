import { WORKBENCH_PROTOCOL_VERSION } from "@/lib/constants/workbench";
import {
  type TerminalClosedReason,
  TerminalClientFrameKind,
  TerminalServerFrameKind,
  WorkbenchChannel,
} from "@/lib/enums/workbench";
import type { WorkbenchClientFrame, WorkbenchWorktree } from "@/lib/schemas";
import type { WorkbenchChannelRef } from "@/lib/types/workbench";
import type { Broadcaster } from "../ws/broadcast.ts";
import type { WorkbenchSocket } from "../ws/connection.ts";
import { createPtyManager } from "./pty-manager.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TerminalClientFrame = Extract<
  WorkbenchClientFrame,
  { channel: WorkbenchChannel.Terminal }
>;

type HandleClientFrameInput = {
  socket: WorkbenchSocket;
  frame: TerminalClientFrame;
};

type CreateTerminalChannelInput = {
  broadcaster: Broadcaster;
};

/** The `terminal` channel: the only place PTY bytes become protocol frames. */
export type TerminalChannel = {
  handleClientFrame: (input: HandleClientFrameInput) => void;
  adoptWorktrees: (worktrees: readonly WorkbenchWorktree[]) => void;
  /** Kill a removed worktree's shell, since its path no longer exists on disk. */
  close: (worktreeId: string) => void;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toChannelRef(worktreeId: string): WorkbenchChannelRef {
  return { channel: WorkbenchChannel.Terminal, channelId: worktreeId };
}

// /////////////////////////////////////////////
/* Channel */
// /////////////////////////////////////////////

// The manager owns processes and bytes and this owns frames, which is why
// `open` hands back the shared closed reason: the mapping is one publish.
/** Wire one daemon's shells to the socket fan-out that carries them. */
export function createTerminalChannel({
  broadcaster,
}: CreateTerminalChannelInput): TerminalChannel {
  function publishClosed(
    worktreeId: string,
    reason: TerminalClosedReason,
  ): void {
    broadcaster.publish(toChannelRef(worktreeId), (seq) => ({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Terminal,
      channelId: worktreeId,
      seq,
      kind: TerminalServerFrameKind.Closed,
      payload: { reason },
    }));
  }

  const manager = createPtyManager({
    // `truncated` goes first so the browser can reset its renderer before the
    // output that follows the hole it names.
    onOutput: ({ worktreeId, data, droppedChars }) => {
      const ref = toChannelRef(worktreeId);

      if (droppedChars > 0) {
        broadcaster.publish(ref, (seq) => ({
          v: WORKBENCH_PROTOCOL_VERSION,
          channel: WorkbenchChannel.Terminal,
          channelId: worktreeId,
          seq,
          kind: TerminalServerFrameKind.Truncated,
          payload: { droppedChars },
        }));
      }

      if (data === "") return;

      broadcaster.publish(ref, (seq) => ({
        v: WORKBENCH_PROTOCOL_VERSION,
        channel: WorkbenchChannel.Terminal,
        channelId: worktreeId,
        seq,
        kind: TerminalServerFrameKind.Output,
        payload: { data },
      }));
    },

    onExit: ({ worktreeId, exitCode, signal }) => {
      broadcaster.publish(toChannelRef(worktreeId), (seq) => ({
        v: WORKBENCH_PROTOCOL_VERSION,
        channel: WorkbenchChannel.Terminal,
        channelId: worktreeId,
        seq,
        kind: TerminalServerFrameKind.Exit,
        payload: { exitCode, signal },
      }));
    },

    readBufferedAmount: (worktreeId) =>
      broadcaster.readBufferedAmount(toChannelRef(worktreeId)),
  });

  return {
    adoptWorktrees: manager.adoptWorktrees,
    close: manager.close,

    handleClientFrame: ({ socket, frame }) => {
      const worktreeId = frame.channelId;

      switch (frame.kind) {
        case TerminalClientFrameKind.Open: {
          const reason = manager.open({
            worktreeId,
            cols: frame.payload.cols,
            rows: frame.payload.rows,
          });
          if (reason !== null) publishClosed(worktreeId, reason);
          return;
        }

        case TerminalClientFrameKind.Input:
          manager.write(worktreeId, frame.payload.data);
          return;

        case TerminalClientFrameKind.Resize:
          manager.resize({
            worktreeId,
            cols: frame.payload.cols,
            rows: frame.payload.rows,
          });
          return;

        // Detaches this connection and nothing else: the shell is the
        // candidate's session, so closing the drawer must not kill it.
        case TerminalClientFrameKind.Close:
          broadcaster.detachChannel(socket, toChannelRef(worktreeId));
          return;
      }
    },
  };
}
