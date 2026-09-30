"use client";

import { useEffect, useState } from "react";
import { useOnboardingTourStore } from "@/stores/onboarding-tour-store";

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Progress is read from localStorage only after mount, so the server render and
// the first client render agree; until then no tour host spotlights anything.
// On the server there is no localStorage, so zustand never attaches `persist`
// to the store: it must not be touched during render.
/** Whether the seen-tour-steps store has loaded from localStorage, rehydrating it on mount. */
export function useOnboardingTourHydrated(): boolean {
  const [hasHydrated, setHasHydrated] = useState(false);

  useEffect(() => {
    const unsubscribe = useOnboardingTourStore.persist.onFinishHydration(() =>
      setHasHydrated(true),
    );
    void useOnboardingTourStore.persist.rehydrate();
    return unsubscribe;
  }, []);

  return hasHydrated;
}
