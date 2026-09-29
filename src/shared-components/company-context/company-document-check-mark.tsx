"use client";

import { motion, useReducedMotion, type Transition } from "motion/react";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompanyDocumentCheckMarkProps = {
  /** Draws the stroke in on mount; false shows it finished, for rows that were already done. */
  shouldDraw: boolean;
  className?: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CHECK_DRAW_TRANSITION: Transition = { duration: 0.4, ease: "easeOut", delay: 0.05 };

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A tick whose stroke draws itself in, marking a document that is ready. */
export function CompanyDocumentCheckMark({ shouldDraw, className }: CompanyDocumentCheckMarkProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={className}>
      <motion.path
        d="M5 12.5 9.5 17 19 7"
        stroke="currentColor"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={shouldDraw && !prefersReducedMotion ? { pathLength: 0 } : false}
        animate={{ pathLength: 1 }}
        transition={CHECK_DRAW_TRANSITION}
      />
    </svg>
  );
}
