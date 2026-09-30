"use client";

import { useEffect, useState } from "react";
import { useOnboardingTourStore } from "@/stores/onboarding-tour-store";

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Progress is read from localStorage only after mount, so the server render and
// the first client render agree; until then no tour host spotlights anything.
/** Whether the seen-tour-steps store has loaded from localStorage, rehydrating it on mount. */
export function useOnboardingTourHydrated(): boolean {
  const [hasHydrated, setHasHydrated] = useState(() =>
    useOnboardingTourStore.persist.hasHydrated(),
  );

  useEffect(() => {
    const unsubscribe = useOnboardingTourStore.persist.onFinishHydration(() =>
      setHasHydrated(true),
    );
    void useOnboardingTourStore.persist.rehydrate();
    return unsubscribe;
  }, []);

  return hasHydrated;
}
