"use client";

import { useReducedMotion } from "motion/react";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TerminalCaretProps = {
  isBlinking: boolean;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Decorative and hidden from assistive technology: the input beside it already
// carries a real caret, and announcing a second one is noise.
/** The block cursor, still when the terminal is busy. */
export function TerminalCaret({ isBlinking }: TerminalCaretProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <span
      aria-hidden="true"
      className={`bg-foreground inline-block h-[1em] w-[0.6ch] align-text-bottom ${
        isBlinking && !prefersReducedMotion ? "animate-pulse" : ""
      }`}
    />
  );
}
