"use client";

import type { ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import {
  SEARCH_CANDIDATE_ENTRANCE_MAX_STEPS,
  SEARCH_CANDIDATE_ENTRANCE_STEP_SECONDS,
} from "@/lib/constants/search-terminal";
import { BlurFade } from "@/shadcn-components/blur-fade";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateCardRevealProps = {
  /** The card's rank, which is also its position in the stagger. */
  ordinal: number;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The server emits result frames back to back with no pacing, so they land in
// effectively one instant: this stagger is a transition, not a progress
// indication, and capping it is what stops a full page of cards from crawling in.
/** Fade one card up as it lands, offset by its rank. */
export function CandidateCardReveal({
  ordinal,
  children,
}: CandidateCardRevealProps) {
  const prefersReducedMotion = useReducedMotion();

  // BlurFade animates opacity and filter, neither of which is transform-based,
  // so MotionConfig's reduced-motion handling would not suppress them. The
  // branch has to be here.
  if (prefersReducedMotion) return <>{children}</>;

  const steps = Math.min(ordinal - 1, SEARCH_CANDIDATE_ENTRANCE_MAX_STEPS);

  return (
    // inView left at its default false, which the installed component reads as
    // "play on mount regardless of viewport" — correct for a card that may land
    // below the fold and would otherwise sit invisible until scrolled to.
    <BlurFade
      direction="up"
      offset={8}
      delay={steps * SEARCH_CANDIDATE_ENTRANCE_STEP_SECONDS}
    >
      {children}
    </BlurFade>
  );
}
