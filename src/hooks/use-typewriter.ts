"use client";

import { useCallback, useEffect, useState } from "react";
import { useReducedMotion } from "motion/react";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseTypewriterInput = {
  /** Expected to be stable for the hook's lifetime. */
  text: string;
  characterDelayMs: number;
  /** False reveals the whole string at once, the same way reduced motion does. */
  isEnabled: boolean;
  /** Must be referentially stable, and idempotent: StrictMode fires it twice. */
  onFinished: () => void;
};

type UseTypewriterResult = {
  /** The prefix revealed so far — the whole string when motion is reduced. */
  visibleText: string;
  isTyping: boolean;
  /** Reveal the rest immediately, so a repeat visitor never waits. */
  skip: () => void;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

/** Reveal a string one character at a time, or all at once if motion is reduced. */
export function useTypewriter({
  text,
  characterDelayMs,
  isEnabled,
  onFinished,
}: UseTypewriterInput): UseTypewriterResult {
  const [typedLength, setTypedLength] = useState(0);
  const prefersReducedMotion = useReducedMotion();

  // Derived rather than written into state by an effect, so the reveal is
  // complete on the render that resolves the preference.
  const visibleLength =
    isEnabled && !prefersReducedMotion ? typedLength : text.length;
  const isComplete = visibleLength >= text.length;

  // The external system is the timer. One timeout per character rather than a
  // single interval, because rescheduling is what lets skip() cancel it.
  useEffect(() => {
    if (isComplete) return;

    const timeoutId = window.setTimeout(
      () => setTypedLength((current) => current + 1),
      characterDelayMs,
    );
    return () => window.clearTimeout(timeoutId);
  }, [isComplete, visibleLength, characterDelayMs]);

  // Completion is announced from its own effect rather than from inside the
  // state updater above, which has to stay pure.
  useEffect(() => {
    if (!isComplete) return;
    onFinished();
  }, [isComplete, onFinished]);

  const skip = useCallback(() => setTypedLength(text.length), [text.length]);

  return {
    visibleText: text.slice(0, visibleLength),
    isTyping: !isComplete,
    skip,
  };
}
