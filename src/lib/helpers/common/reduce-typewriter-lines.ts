import {
  TypewriterDirection,
  TypewriterLinesDispatchKind,
} from "@/lib/enums/typewriter";
import type {
  TypewriterLinesDispatch,
  TypewriterLinesState,
} from "@/lib/types/typewriter";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Advance a cycling typewriter: type, hold, erase, then the next line, looping. */
export function reduceTypewriterLines(
  state: TypewriterLinesState,
  dispatch: TypewriterLinesDispatch,
): TypewriterLinesState {
  switch (dispatch.kind) {
    // Guarded rather than idempotent by accident: useTypewriter fires its
    // callback from inside an effect, which StrictMode invokes twice.
    case TypewriterLinesDispatchKind.FinishLine: {
      if (
        dispatch.lineIndex !== state.lineIndex ||
        dispatch.direction !== state.direction ||
        state.isHolding
      ) {
        return state;
      }

      if (state.direction === TypewriterDirection.Typing) {
        return { ...state, isHolding: true };
      }

      return {
        lineIndex: (state.lineIndex + 1) % dispatch.lineCount,
        direction: TypewriterDirection.Typing,
        isHolding: false,
      };
    }

    case TypewriterLinesDispatchKind.StartErasing: {
      if (!state.isHolding) return state;

      return {
        ...state,
        direction: TypewriterDirection.Erasing,
        isHolding: false,
      };
    }
  }
}
