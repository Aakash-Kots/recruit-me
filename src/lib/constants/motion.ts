import type { Transition } from "motion/react";

/** The transition an animation falls back to when the viewer prefers reduced motion: none. */
export const REDUCED_MOTION_TRANSITION: Transition = { duration: 0 };
