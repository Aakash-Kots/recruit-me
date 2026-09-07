"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Progress is written to Postgres by the Inngest worker, a separate process the
// Next server never hears from, so there is nothing to push and the page would
// otherwise render one stale snapshot of a job that runs for minutes.
/** Re-fetch the current route while work is in flight and the tab is visible. */
export function useAutoRefresh(isActive: boolean, intervalMs: number): void {
  const router = useRouter();

  useEffect(() => {
    if (!isActive) return;

    let interval: number | undefined;

    // Paused rather than merely throttled while hidden: a batch left open in a
    // background tab would otherwise re-query for as long as the tab lives.
    function sync() {
      window.clearInterval(interval);
      if (document.hidden) return;

      router.refresh();
      interval = window.setInterval(() => router.refresh(), intervalMs);
    }

    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [isActive, intervalMs, router]);
}
