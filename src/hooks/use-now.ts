"use client";

import { useEffect, useState } from "react";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NOW_TICK_MS = 60_000;

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Null until mounted, like the local time zone: the server's clock is not the
// reader's, so anything relative to now would render twice and disagree.
/** The current instant, refreshed every minute once the component has mounted. */
export function useNow(): Date | null {
  const [now, setNow] = useState<Date | null>(null);

  // The external system is the wall clock.
  useEffect(() => {
    setNow(new Date());
    const intervalId = window.setInterval(() => setNow(new Date()), NOW_TICK_MS);
    return () => window.clearInterval(intervalId);
  }, []);

  return now;
}
