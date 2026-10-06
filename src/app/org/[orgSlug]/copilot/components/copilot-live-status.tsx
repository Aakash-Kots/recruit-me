"use client";

import { Sparkle } from "@phosphor-icons/react";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  type Transition,
} from "motion/react";
import { REDUCED_MOTION_TRANSITION } from "@/lib/constants/motion";
import { AnimatedShinyText } from "@/shadcn-components/animated-shiny-text";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotLiveStatusProps = {
  /** What the copilot is doing now, e.g. "Reading a resume…". */
  label: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CROSS_FADE_TRANSITION: Transition = { duration: 0.18, ease: "easeOut" };

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The model's raw reasoning is never shown: it is scratch work, often wrong or
// half-formed. Old and new labels share one grid cell, so the swap never shifts the line.
/** A live turn's one shimmering line saying what the copilot is doing now. */
export function CopilotLiveStatus({ label }: CopilotLiveStatusProps) {
  const prefersReducedMotion = useReducedMotion();
  const transition = prefersReducedMotion
    ? REDUCED_MOTION_TRANSITION
    : CROSS_FADE_TRANSITION;

  return (
    <p className="flex items-center gap-2 text-xs text-muted-foreground">
      <Sparkle className="shrink-0 text-primary" weight="fill" />
      <span className="grid min-w-0">
        <AnimatePresence initial={false}>
          <motion.span
            key={label}
            className="truncate [grid-area:1/1]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={transition}
          >
            <AnimatedShinyText className="mx-0">{label}</AnimatedShinyText>
          </motion.span>
        </AnimatePresence>
      </span>
    </p>
  );
}
