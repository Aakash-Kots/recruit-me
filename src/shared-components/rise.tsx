"use client";

import { motion, useReducedMotion, type Transition } from "motion/react";
import type { ReactNode } from "react";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RiseProps = {
  /** Seconds after mount at which this piece lands. */
  at: number;
  /** Slide in from the left instead of from below. */
  fromLeft?: boolean;
  className?: string;
  children?: ReactNode;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const RISE_TRANSITION: Transition = { duration: 0.3, ease: "easeOut" };

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Opacity is not transform-based, so MotionConfig would not suppress it: the
// reduced-motion branch has to skip the entrance here.
/** Fades a piece of a scripted scene in, a few pixels up or across, at a set moment after mount. */
export function Rise({ at, fromLeft = false, className, children }: RiseProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      className={className}
      initial={
        prefersReducedMotion
          ? false
          : { opacity: 0, x: fromLeft ? -6 : 0, y: fromLeft ? 0 : 6 }
      }
      animate={{ opacity: 1, x: 0, y: 0 }}
      transition={{ ...RISE_TRANSITION, delay: at }}
    >
      {children}
    </motion.div>
  );
}
