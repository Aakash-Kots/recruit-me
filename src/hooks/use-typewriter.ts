"use client";

import { useEffect, useState } from "react";
import { useReducedMotion } from "motion/react";
import { TypewriterDirection } from "@/lib/enums/typewriter";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseTypewriterInput = {
  /** May change once an erase has reached zero, so the next line types from empty. */
  text: string;
  direction: TypewriterDirection;
  characterDelayMs: number;
  /** Must be referentially stable per state, and idempotent: StrictMode fires it twice. */
  onFinished: () => void;
};

type UseTypewriterResult = {
  /** The prefix on screen — the whole string when motion is reduced. */
  visibleText: string;
  /** False once the current direction has run its course. */
  isAnimating: boolean;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

/** Type a string one character at a time, or erase it; all at once if motion is reduced. */
export function useTypewriter({
  text,
  direction,
  characterDelayMs,
  onFinished,
}: UseTypewriterInput): UseTypewriterResult {
  const [typedLength, setTypedLength] = useState(0);
  const isStatic = useReducedMotion() === true;
  const isErasing = direction === TypewriterDirection.Erasing;

  // Derived rather than written into state by an effect, so the reveal is
  // complete on the render that resolves the preference.
  const visibleLength = isStatic
    ? text.length
    : Math.min(typedLength, text.length);
  const isComplete = isErasing
    ? visibleLength <= 0
    : visibleLength >= text.length;

  // The external system is the timer: one timeout per character, in either direction.
  useEffect(() => {
    if (isStatic || isComplete) return;

    const timeoutId = window.setTimeout(
      () => setTypedLength((current) => Math.max(0, current + (isErasing ? -1 : 1))),
      characterDelayMs,
    );
    return () => window.clearTimeout(timeoutId);
  }, [isStatic, isComplete, isErasing, visibleLength, characterDelayMs]);

  // Announced from its own effect, since the updater above has to stay pure.
  // Static text never announces, so nothing downstream schedules an erase.
  useEffect(() => {
    if (!isComplete || isStatic) return;
    onFinished();
  }, [isComplete, isStatic, onFinished]);

  return {
    visibleText: text.slice(0, visibleLength),
    isAnimating: !isStatic && !isComplete,
  };
}
