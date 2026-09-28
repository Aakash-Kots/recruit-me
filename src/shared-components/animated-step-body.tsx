"use client";

import { AnimatePresence, motion, useReducedMotion, type Variants } from "motion/react";
import { type ReactNode, useEffect, useRef, useState } from "react";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AnimatedStepBodyProps = {
  /** Changing it slides the old step out and the new one in. */
  stepKey: string;
  /** Slides the new step in from the left, for going back. */
  isReversed: boolean;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Driven by `custom`, the signed slide offset, so an exiting step reads the
// direction of the change that removed it rather than the one that added it.
const STEP_VARIANTS: Variants = {
  enter: (offset: number) => ({ opacity: 0, x: offset }),
  center: { opacity: 1, x: 0 },
  exit: (offset: number) => ({ opacity: 0, x: -offset }),
};

const HEIGHT_TRANSITION = { type: "spring", duration: 0.3, bounce: 0 } as const;

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// `popLayout` lifts the exiting step out of flow, so the measured height is the
// new step's from the first frame and the container eases straight to it.
/** Slides between steps and eases its height to whatever the current step, or a change inside it, needs. */
export function AnimatedStepBody({ stepKey, isReversed, children }: AnimatedStepBodyProps) {
  const prefersReducedMotion = useReducedMotion();
  const contentRef = useRef<HTMLDivElement>(null);
  const [contentHeight, setContentHeight] = useState<number | "auto">("auto");

  useEffect(() => {
    const content = contentRef.current;
    if (content === null) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined) setContentHeight(entry.borderBoxSize[0]?.blockSize ?? entry.contentRect.height);
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  const slideOffset = prefersReducedMotion ? 0 : isReversed ? -24 : 24;

  return (
    <motion.div
      initial={false}
      animate={{ height: contentHeight }}
      transition={prefersReducedMotion ? { duration: 0 } : HEIGHT_TRANSITION}
      className="-m-1 overflow-hidden"
    >
      <div ref={contentRef} className="relative p-1">
        <AnimatePresence mode="popLayout" initial={false} custom={slideOffset}>
          <motion.div
            key={stepKey}
            custom={slideOffset}
            variants={STEP_VARIANTS}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: 0.2, ease: "easeOut" }}
          >
            {children}
          </motion.div>
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
