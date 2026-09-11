import { WORKBENCH_WS_RING_BUFFER_SIZE } from "@/lib/constants/workbench";
import type { WorkbenchServerFrame } from "@/lib/schemas";
import type {
  WorkbenchFramesSince,
  WorkbenchRingBufferState,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// `nextSeq` never regresses, so a frame built from a stale read cannot make the
// daemon reuse a sequence number a client has already rendered.
/** Record a sent frame, evicting whatever no longer fits the replay window. */
export function appendWorkbenchFrame(
  state: WorkbenchRingBufferState,
  frame: WorkbenchServerFrame,
): WorkbenchRingBufferState {
  return {
    frames: [...state.frames, frame].slice(-WORKBENCH_WS_RING_BUFFER_SIZE),
    nextSeq: Math.max(state.nextSeq, frame.seq + 1),
  };
}

// A gap is either eviction (the buffer starts after the frame the client wants)
// or a daemon restart (the client is ahead of a sequence that reset to zero).
/** What a reconnecting client missed, and whether the buffer can still supply it. */
export function readWorkbenchFramesSince(
  state: WorkbenchRingBufferState,
  lastSeq: number | null,
): WorkbenchFramesSince {
  if (lastSeq === null) return { frames: state.frames, hasGap: false };

  const oldestFrame = state.frames[0];

  return {
    frames: state.frames.filter((frame) => frame.seq > lastSeq),
    hasGap:
      lastSeq >= state.nextSeq ||
      (oldestFrame !== undefined && oldestFrame.seq > lastSeq + 1),
  };
}
