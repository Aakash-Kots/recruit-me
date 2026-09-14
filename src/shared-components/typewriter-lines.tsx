"use client";

import { useCallback, useEffect, useReducer } from "react";
import { useTypewriter } from "@/hooks/use-typewriter";
import {
  TYPEWRITER_ERASING_DELAY_MS,
  TYPEWRITER_HOLD_MS,
  TYPEWRITER_TYPING_DELAY_MS,
} from "@/lib/constants/typewriter";
import {
  TypewriterDirection,
  TypewriterLinesDispatchKind,
} from "@/lib/enums/typewriter";
import { reduceTypewriterLines } from "@/lib/helpers/common/reduce-typewriter-lines";
import type { TypewriterLinesState } from "@/lib/types/typewriter";
import { TerminalCaret } from "@/shared-components/terminal-caret";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TypewriterLinesProps = {
  /** Cycled in order and looped; the first is what screen readers hear. */
  lines: readonly string[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const INITIAL_TYPEWRITER_LINES_STATE: TypewriterLinesState = {
  lineIndex: 0,
  direction: TypewriterDirection.Typing,
  isHolding: false,
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The animated text is hidden from assistive technology: a line re-announced
// every few seconds is noise, so the first line is read once instead.
/** Types each line, holds it, erases it and moves to the next, looping; static under reduced motion. */
export function TypewriterLines({ lines }: TypewriterLinesProps) {
  const [state, dispatch] = useReducer(
    reduceTypewriterLines,
    INITIAL_TYPEWRITER_LINES_STATE,
  );
  const { lineIndex, direction, isHolding } = state;

  const handleFinishLine = useCallback(
    () =>
      dispatch({
        kind: TypewriterLinesDispatchKind.FinishLine,
        lineIndex,
        direction,
        lineCount: lines.length,
      }),
    [lineIndex, direction, lines.length],
  );

  const { visibleText, isAnimating } = useTypewriter({
    text: lines[lineIndex] ?? "",
    direction,
    characterDelayMs:
      direction === TypewriterDirection.Typing
        ? TYPEWRITER_TYPING_DELAY_MS
        : TYPEWRITER_ERASING_DELAY_MS,
    onFinished: handleFinishLine,
  });

  // The external system is the hold timer.
  useEffect(() => {
    if (!isHolding) return;

    const timeoutId = window.setTimeout(
      () => dispatch({ kind: TypewriterLinesDispatchKind.StartErasing }),
      TYPEWRITER_HOLD_MS,
    );
    return () => window.clearTimeout(timeoutId);
  }, [isHolding]);

  return (
    <p className="text-muted-foreground min-h-10 max-w-[34ch] font-mono text-[13px] leading-5">
      <span className="sr-only">{lines[0]}</span>
      <span aria-hidden="true">
        {visibleText}
        <span className="ml-0.5">
          <TerminalCaret isBlinking={!isAnimating} />
        </span>
      </span>
    </p>
  );
}
