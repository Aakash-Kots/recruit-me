"use client";

import { useSyncExternalStore } from "react";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

function subscribeToReducedMotion(onChange: () => void): () => void {
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

// Unlike motion's `useReducedMotion`, hydration renders the server's answer
// first, so a component that branches its tree on it never mismatches.
/** Whether the viewer asks for reduced motion, false on the server and while hydrating. */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeToReducedMotion,
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => false,
  );
}
