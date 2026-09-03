"use client";

import type { ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import { AUTH_TERMINAL_REVEAL_STEP_SECONDS } from "@/lib/constants/auth-terminal";
import { BlurFade } from "@/shadcn-components/blur-fade";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AuthTerminalRevealProps = {
  /** Position in the cascade, counted from the top of whatever just appeared. */
  ordinal: number;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Plays on mount, so each part animates once at the moment it is revealed and
// never again as the form re-renders around it.
/** Fade one part of the flow up as it arrives, offset by its place in the cascade. */
export function AuthTerminalReveal({
  ordinal,
  children,
}: AuthTerminalRevealProps) {
  const prefersReducedMotion = useReducedMotion();

  // BlurFade animates opacity and filter, neither of which is transform-based,
  // so MotionConfig's reduced-motion handling would not suppress them. The
  // branch has to be here.
  if (prefersReducedMotion) return <>{children}</>;

  return (
    <BlurFade
      direction="up"
      offset={6}
      delay={ordinal * AUTH_TERMINAL_REVEAL_STEP_SECONDS}
    >
      {children}
    </BlurFade>
  );
}
