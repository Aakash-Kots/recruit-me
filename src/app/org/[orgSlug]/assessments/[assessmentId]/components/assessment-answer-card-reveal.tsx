"use client";

import type { ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import { ASSESSMENT_ANSWER_CARD_ENTRANCE_STEP_SECONDS } from "@/lib/constants/assessments";
import { cn } from "@/lib/helpers/common/cn";
import { BlurFade } from "@/shadcn-components/blur-fade";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentAnswerCardRevealProps = {
  /** The card's place on the board, counting from 0, which sets its delay. */
  position: number;
  /** Spans both board columns, so an odd card out never leaves an empty cell. */
  isFullWidth: boolean;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// BlurFade animates opacity and filter, which MotionConfig's reduced-motion
// handling leaves alone, so the opt-out has to branch here.
/** Fade one answer card up as the overview loads, a beat after the one before it. */
export function AssessmentAnswerCardReveal({
  position,
  isFullWidth,
  children,
}: AssessmentAnswerCardRevealProps) {
  const prefersReducedMotion = useReducedMotion();
  const className = cn("grid", isFullWidth && "lg:col-span-2");
  if (prefersReducedMotion) return <div className={className}>{children}</div>;

  return (
    // The grid wrapper lets the card stretch to its row's height, so paired
    // cards line up whatever their content.
    <BlurFade
      direction="up"
      offset={8}
      delay={position * ASSESSMENT_ANSWER_CARD_ENTRANCE_STEP_SECONDS}
      className={className}
    >
      {children}
    </BlurFade>
  );
}
