"use client";

import { useEffect } from "react";
import type { TourTarget } from "@/lib/enums/onboarding";
import { useOnboardingTourStore } from "@/stores/onboarding-tour-store";

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// The element itself carries `data-tour`; this only tells the tour it is on
// screen, so a step waits for its page instead of timing out on a missing target.
/** Mark a guided-tour target as mounted for as long as the caller is; undefined registers nothing. */
export function useTourAnchor(target: TourTarget | undefined): void {
  const registerTarget = useOnboardingTourStore((state) => state.registerTarget);
  const unregisterTarget = useOnboardingTourStore(
    (state) => state.unregisterTarget,
  );

  useEffect(() => {
    if (target === undefined) return;
    registerTarget(target);
    return () => unregisterTarget(target);
  }, [target, registerTarget, unregisterTarget]);
}
