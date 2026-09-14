"use client";

import { useEffect, useState } from "react";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseCountdownInput = {
  durationSeconds: number;
};

type UseCountdownResult = {
  remainingSeconds: number;
  /** Start again from the full duration. */
  restart: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const COUNTDOWN_TICK_MS = 1_000;

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// A timeout per second rather than a wall-clock deadline: a throttled background
// tab only makes the wait longer, which is the safe side of a rate limit.
/** Count down whole seconds from a duration, starting on mount. */
export function useCountdown({
  durationSeconds,
}: UseCountdownInput): UseCountdownResult {
  const [remainingSeconds, setRemainingSeconds] = useState(durationSeconds);

  // The external system is the timer.
  useEffect(() => {
    if (remainingSeconds <= 0) return;

    const timeoutId = window.setTimeout(
      () => setRemainingSeconds((current) => Math.max(0, current - 1)),
      COUNTDOWN_TICK_MS,
    );
    return () => window.clearTimeout(timeoutId);
  }, [remainingSeconds]);

  return {
    remainingSeconds,
    restart: () => setRemainingSeconds(durationSeconds),
  };
}
