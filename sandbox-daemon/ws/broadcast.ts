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
  /** Stop sending this connection a channel it is no longer rendering. */
  detachChannel: (socket: WorkbenchSocket, ref: WorkbenchChannelRef) => void;
  /** The largest unflushed byte count across the sockets attached to one channel. */
  readBufferedAmount: (ref: WorkbenchChannelRef) => number;
  /** Stamp a frame with the channel's next `seq`, buffer it, and send it. */
  publish: (
    ref: WorkbenchChannelRef,
    toFrame: (seq: number) => WorkbenchServerFrame,
  ) => void;
  /** Stamp and buffer a frame like `publish`, but deliver it to one socket only. */
  publishTo: (
    socket: WorkbenchSocket,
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
        socket.send(JSON.stringify(frame));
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

    detachChannel: (socket, ref) => {
      socket.data.attachments.delete(toWorkbenchChannelKey(ref));
    },

    // A stalled socket blocks its own terminal's output indefinitely, and
    // deliberately: `ws/server.ts`'s ping loop is what eventually closes it.
    readBufferedAmount: (ref) => {
      const key = toWorkbenchChannelKey(ref);
      let largest = 0;

      for (const socket of connections) {
        if (!socket.data.attachments.has(key)) continue;
        largest = Math.max(largest, socket.getBufferedAmount());
      }

      return largest;
    },

    // Serialised at most once, and never at all when nothing is attached — the
    // common case while a `top` streams into the ring with the drawer closed.
    publish: (ref, toFrame) => {
      const key = toWorkbenchChannelKey(ref);
      const state = buffers.get(key) ?? EMPTY_RING_BUFFER;
      const frame = toFrame(state.nextSeq);
      buffers.set(key, appendWorkbenchFrame(state, frame));
      let serialized: string | null = null;

      for (const socket of connections) {
        if (!socket.data.attachments.has(key)) continue;
        serialized ??= JSON.stringify(frame);
        socket.send(serialized);
        socket.data.attachments.set(key, frame.seq);
      }
    },

    // A driver-role change is addressed to one connection, not the channel, but
    // still shares the seq line so it stays ordered against the stream beside it.
    publishTo: (socket, ref, toFrame) => {
      const key = toWorkbenchChannelKey(ref);
      const state = buffers.get(key) ?? EMPTY_RING_BUFFER;
      const frame = toFrame(state.nextSeq);
      buffers.set(key, appendWorkbenchFrame(state, frame));
      socket.send(JSON.stringify(frame));
      socket.data.attachments.set(key, frame.seq);
    },

    readConnections: () => connections,
    readConnectionCount: () => connections.size,
  };

  return broadcaster;
}
