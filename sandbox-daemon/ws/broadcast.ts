import { WORKBENCH_PROTOCOL_VERSION } from "@/lib/constants/workbench";
import {
  ControlServerFrameKind,
  WorkbenchChannel,
} from "@/lib/enums/workbench";
import { toWorkbenchChannelKey } from "@/lib/helpers/workbench/to-workbench-channel-key";
import {
  appendWorkbenchFrame,
  readWorkbenchFramesSince,
} from "@/lib/helpers/workbench/workbench-ring-buffer";
import type { WorkbenchServerFrame } from "@/lib/schemas";
import type {
  WorkbenchChannelRef,
  WorkbenchRingBufferState,
} from "@/lib/types/workbench";
import type { WorkbenchSocket } from "./connection.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AttachChannelInput = {
  socket: WorkbenchSocket;
  ref: WorkbenchChannelRef;
  /** The last `seq` the client rendered, or null to replay everything held. */
  lastSeq: number | null;
};

/** The daemon's fan-out: one sequence and one replay buffer per channel. */
export type Broadcaster = {
  register: (socket: WorkbenchSocket) => void;
  unregister: (socket: WorkbenchSocket) => void;
  attachChannel: (input: AttachChannelInput) => void;
  /** Stamp a frame with the channel's next `seq`, buffer it, and send it. */
  publish: (
    ref: WorkbenchChannelRef,
    toFrame: (seq: number) => WorkbenchServerFrame,
  ) => void;
  readConnections: () => Iterable<WorkbenchSocket>;
  readConnectionCount: () => number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The one channel with a single instance, so the one with no `channelId`. */
export const CONTROL_CHANNEL_REF: WorkbenchChannelRef = {
  channel: WorkbenchChannel.Control,
  channelId: null,
};

const EMPTY_RING_BUFFER: WorkbenchRingBufferState = { frames: [], nextSeq: 0 };

// /////////////////////////////////////////////
/* Broadcaster */
// /////////////////////////////////////////////

/** Create the fan-out every channel of one daemon's sockets shares. */
export function createBroadcaster(): Broadcaster {
  const connections = new Set<WorkbenchSocket>();
  const buffers = new Map<string, WorkbenchRingBufferState>();

  function send(socket: WorkbenchSocket, frame: WorkbenchServerFrame): void {
    socket.send(JSON.stringify(frame));
  }

  const broadcaster: Broadcaster = {
    register: (socket) => {
      connections.add(socket);
    },

    unregister: (socket) => {
      connections.delete(socket);
    },

    // Replayed frames carry the `seq` they were sent with, so a client that
    // reconnects mid-stream can dedupe against what it already rendered.
    attachChannel: ({ socket, ref, lastSeq }) => {
      const key = toWorkbenchChannelKey(ref);
      const state = buffers.get(key) ?? EMPTY_RING_BUFFER;
      const { frames, hasGap } = readWorkbenchFramesSince(state, lastSeq);

      socket.data.attachments.set(key, lastSeq ?? -1);
      for (const frame of frames) {
        send(socket, frame);
        socket.data.attachments.set(key, frame.seq);
      }

      if (!hasGap) return;

      broadcaster.publish(CONTROL_CHANNEL_REF, (seq) => ({
        v: WORKBENCH_PROTOCOL_VERSION,
        channel: WorkbenchChannel.Control,
        seq,
        kind: ControlServerFrameKind.ReplayGap,
        payload: { channel: ref.channel, channelId: ref.channelId },
      }));
    },

    publish: (ref, toFrame) => {
      const key = toWorkbenchChannelKey(ref);
      const state = buffers.get(key) ?? EMPTY_RING_BUFFER;
      const frame = toFrame(state.nextSeq);
      buffers.set(key, appendWorkbenchFrame(state, frame));

      for (const socket of connections) {
        if (!socket.data.attachments.has(key)) continue;
        send(socket, frame);
        socket.data.attachments.set(key, frame.seq);
      }
    },

    readConnections: () => connections,
    readConnectionCount: () => connections.size,
  };

  return broadcaster;
}
