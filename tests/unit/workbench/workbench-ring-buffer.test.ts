import { describe, expect, test } from "vitest";
import {
  WORKBENCH_PROTOCOL_VERSION,
  WORKBENCH_WS_RING_BUFFER_SIZE,
} from "@/lib/constants/workbench";
import {
  ControlServerFrameKind,
  WorkbenchBootstrapStage,
  WorkbenchChannel,
} from "@/lib/enums/workbench";
import {
  appendWorkbenchFrame,
  readWorkbenchFramesSince,
} from "@/lib/helpers/workbench/workbench-ring-buffer";
import type { WorkbenchServerFrame } from "@/lib/schemas";
import type { WorkbenchRingBufferState } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EMPTY_STATE: WorkbenchRingBufferState = { frames: [], nextSeq: 0 };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toFrame(seq: number): WorkbenchServerFrame {
  return {
    v: WORKBENCH_PROTOCOL_VERSION,
    channel: WorkbenchChannel.Control,
    seq,
    kind: ControlServerFrameKind.BootstrapProgress,
    payload: { stage: WorkbenchBootstrapStage.Cloning, detail: null },
  };
}

function toStateOf(count: number): WorkbenchRingBufferState {
  let state = EMPTY_STATE;
  for (let seq = 0; seq < count; seq += 1) {
    state = appendWorkbenchFrame(state, toFrame(seq));
  }

  return state;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("workbenchRingBuffer", () => {
  test("each appended frame advances the sequence the next one takes", () => {
    expect(toStateOf(3).nextSeq).toBe(3);
  });

  test("appending leaves the previous state untouched", () => {
    const state = toStateOf(1);
    appendWorkbenchFrame(state, toFrame(1));

    expect(state.frames).toHaveLength(1);
  });

  // Bounded so a long-lived terminal cannot grow the daemon's memory forever.
  test("the buffer keeps only the most recent frames", () => {
    const state = toStateOf(WORKBENCH_WS_RING_BUFFER_SIZE + 10);

    expect(state.frames).toHaveLength(WORKBENCH_WS_RING_BUFFER_SIZE);
    expect(state.frames[0]?.seq).toBe(10);
  });

  test("a client with no sequence is replayed everything held", () => {
    expect(readWorkbenchFramesSince(toStateOf(3), null)).toEqual({
      frames: toStateOf(3).frames,
      hasGap: false,
    });
  });

  test("a reconnecting client is replayed only what it has not seen", () => {
    const { frames, hasGap } = readWorkbenchFramesSince(toStateOf(5), 2);

    expect(frames.map((frame) => frame.seq)).toEqual([3, 4]);
    expect(hasGap).toBe(false);
  });

  test("a sequence older than the buffer reports a gap", () => {
    const state = toStateOf(WORKBENCH_WS_RING_BUFFER_SIZE + 10);

    expect(readWorkbenchFramesSince(state, 2).hasGap).toBe(true);
  });

  // A sequence the daemon has never issued means the client is talking to a
  // different daemon than the one it last rendered.
  test("a sequence ahead of the buffer reports a gap", () => {
    expect(readWorkbenchFramesSince(toStateOf(3), 9).hasGap).toBe(true);
  });
});
