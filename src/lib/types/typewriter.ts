import type {
  TypewriterDirection,
  TypewriterLinesDispatchKind,
} from "@/lib/enums/typewriter";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** Which line a cycling typewriter is on, and what it is doing to it. */
export type TypewriterLinesState = {
  lineIndex: number;
  direction: TypewriterDirection;
  /** True while a fully typed line waits before it starts erasing. */
  isHolding: boolean;
};

// FinishLine names the line and direction it finished, so a repeat fired by
// StrictMode after the state has already moved on can be recognised and ignored.
/** Everything that can change a cycling typewriter's state. */
export type TypewriterLinesDispatch =
  | {
      kind: TypewriterLinesDispatchKind.FinishLine;
      lineIndex: number;
      direction: TypewriterDirection;
      lineCount: number;
    }
  | { kind: TypewriterLinesDispatchKind.StartErasing };
