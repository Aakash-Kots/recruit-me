import {
  WORKBENCH_TERMINAL_OUTPUT_FRAME_MAX_CHARS,
  WORKBENCH_TERMINAL_PENDING_MAX_CHARS,
} from "@/lib/constants/workbench";
import type {
  TerminalOutputBuffer,
  TerminalOutputTake,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Oldest-first is the right eviction for a terminal: the tail is what the
// candidate is about to read and what leaves the screen in a sane state.
/** Fold one PTY chunk into a buffer, dropping whatever no longer fits. */
export function appendTerminalOutput(
  state: TerminalOutputBuffer,
  chunk: string,
): TerminalOutputBuffer {
  const combined = state.pending + chunk;
  const overflow = combined.length - WORKBENCH_TERMINAL_PENDING_MAX_CHARS;

  if (overflow <= 0) return { ...state, pending: combined };

  return {
    pending: combined.slice(overflow),
    droppedChars: state.droppedChars + overflow,
  };
}

// Escape sequences split across takes are fine — xterm's parser holds partials
// across `write()` calls — but a split surrogate pair is an invalid UTF-8
// payload, so the cut backs off one character rather than halving one.
/** Take at most one frame's worth off the front of a buffer. */
export function takeTerminalOutputFrame(
  state: TerminalOutputBuffer,
): TerminalOutputTake {
  const limit = Math.min(
    state.pending.length,
    WORKBENCH_TERMINAL_OUTPUT_FRAME_MAX_CHARS,
  );
  const lastCode = state.pending.charCodeAt(limit - 1);
  const isSplitPair =
    limit < state.pending.length && lastCode >= 0xd800 && lastCode <= 0xdbff;
  const end = isSplitPair ? limit - 1 : limit;

  return {
    data: state.pending.slice(0, end),
    droppedChars: state.droppedChars,
    rest: { pending: state.pending.slice(end), droppedChars: 0 },
  };
}
