"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseRefreshAtInstantInput = {
  /** When the server's answer is next due to change; null means it never is. */
  instant: Date | null;
  /** The server's clock when it rendered, so local skew doesn't shift the refresh. */
  serverNow: Date;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Browsers store timeout delays as a signed 32-bit int and fire at once past it.
const MAX_BROWSER_TIMEOUT_MS = 2 ** 31 - 1;

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// The refresh brings a new serverNow and instant, which re-runs the effect, so a
// server still finishing its work is simply asked again at the next instant.
/** Re-renders the page's server components once the server's clock passes `instant`. */
export function useRefreshAtInstant({
  instant,
  serverNow,
}: UseRefreshAtInstantInput): void {
  const router = useRouter();
  const instantMs = instant?.getTime() ?? null;
  const serverNowMs = serverNow.getTime();

  // The external systems are the timer and the tab's visibility.
  useEffect(() => {
    if (instantMs === null) return;

    const offsetMs = serverNowMs - Date.now();
    let timeoutId: number | undefined;
    let hasRefreshed = false;

    // Timers are throttled in a background tab, so each arm re-measures the wall clock.
    const armRefresh = () => {
      window.clearTimeout(timeoutId);
      if (hasRefreshed) return;
      const remainingMs = instantMs - (Date.now() + offsetMs);
      if (remainingMs <= 0) {
        hasRefreshed = true;
        router.refresh();
        return;
      }
      timeoutId = window.setTimeout(
        armRefresh,
        Math.min(remainingMs, MAX_BROWSER_TIMEOUT_MS),
      );
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") armRefresh();
    };

    armRefresh();
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.clearTimeout(timeoutId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [instantMs, serverNowMs, router]);
}
