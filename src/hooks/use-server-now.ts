"use client";

import { useEffect, useState } from "react";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseServerNowInput = {
  /** The server's clock when it rendered; a fresh one arrives with every refresh. */
  serverNow: Date;
  tickMs: number;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Each tick re-reads the wall clock through a fixed offset rather than counting
// ticks, so a throttled background tab is right the moment it wakes.
/** The server's current instant, corrected for the local clock's skew; null until mounted. */
export function useServerNow({
  serverNow,
  tickMs,
}: UseServerNowInput): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  const serverNowMs = serverNow.getTime();

  // The external system is the wall clock.
  useEffect(() => {
    const offsetMs = serverNowMs - Date.now();
    const readServerNow = () => new Date(Date.now() + offsetMs);
    setNow(readServerNow());
    const intervalId = window.setInterval(
      () => setNow(readServerNow()),
      tickMs,
    );
    return () => window.clearInterval(intervalId);
  }, [serverNowMs, tickMs]);

  return now;
}
