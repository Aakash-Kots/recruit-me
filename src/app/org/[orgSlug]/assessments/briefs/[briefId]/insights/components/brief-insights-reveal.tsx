"use client";

import type { ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import { BRIEF_INSIGHTS_ENTRANCE_STEP_SECONDS } from "@/lib/constants/assessments";
import { BlurFade } from "@/shadcn-components/blur-fade";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefInsightsRevealProps = {
  /** The section's place on the page, counting from 0, which sets its delay. */
  position: number;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// BlurFade animates opacity and filter, which MotionConfig's reduced-motion
// handling leaves alone, so the opt-out has to branch here.
/** Fade one Insights section up as the tab loads, a beat after the one before it. */
export function BriefInsightsReveal({
  position,
  children,
}: BriefInsightsRevealProps) {
  const prefersReducedMotion = useReducedMotion();
  if (prefersReducedMotion) return <div className="grid">{children}</div>;

  return (
    // The grid wrapper lets a tile stretch to its row's height, so the tile
    // strip's dividers line up whatever each tile holds.
    <BlurFade
      direction="up"
      offset={8}
      delay={position * BRIEF_INSIGHTS_ENTRANCE_STEP_SECONDS}
      className="grid"
    >
      {children}
    </BlurFade>
  );
}
