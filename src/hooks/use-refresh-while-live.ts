"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseRefreshWhileLiveInput = {
  /** Whether the page shows work the server is still doing. */
  isLive: boolean;
  intervalMs: number;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Each refresh brings fresh props, so polling stops by itself once nothing is live.
/** Re-renders the page's server components on an interval while `isLive` holds. */
export function useRefreshWhileLive({
  isLive,
  intervalMs,
}: UseRefreshWhileLiveInput): void {
  const router = useRouter();

  // The external system is the timer; a hidden tab skips its ticks.
  useEffect(() => {
    if (!isLive) return;

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, intervalMs);
    return () => window.clearInterval(intervalId);
  }, [isLive, intervalMs, router]);
}
