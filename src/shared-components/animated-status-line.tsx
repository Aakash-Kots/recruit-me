"use client";

import { AnimatePresence, motion, useReducedMotion, type Transition } from "motion/react";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AnimatedStatusLineProps = {
  label: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STATUS_SWAP_TRANSITION: Transition = { duration: 0.25, ease: "easeOut" };

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A pulsing-dot status line that rolls each new label up into place and announces it. */
export function AnimatedStatusLine({ label }: AnimatedStatusLineProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div
      role="status"
      aria-live="polite"
      className="text-muted-foreground flex h-6 items-center justify-center gap-2 overflow-hidden text-sm"
    >
      <span
        aria-hidden
        className="bg-primary size-1.5 shrink-0 animate-pulse rounded-full motion-reduce:animate-none"
      />
      {prefersReducedMotion ? (
        <span>{label}</span>
      ) : (
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={label}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={STATUS_SWAP_TRANSITION}
          >
            {label}
          </motion.span>
        </AnimatePresence>
      )}
    </div>
  );
}
