"use client";

import { useServerNow } from "@/hooks/use-server-now";
import type { AssessmentCountdownStage } from "@/lib/enums/assessments";
import { resolveCountdownStage } from "@/lib/helpers/assessments/resolve-countdown-stage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseAssessmentCountdownInput = {
  /** A timed attempt's time-up, or null for one with no running clock. */
  timedDueAt: Date | null;
  /** The server's clock when it rendered. */
  serverNow: Date;
};

type AssessmentCountdownState = {
  /** The server's current instant; null until mounted. */
  now: Date | null;
  /** How close time-up is; null with no clock or before mount. */
  stage: AssessmentCountdownStage | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const COUNTDOWN_TICK_MS = 1_000;

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Counts against the server's clock, not the laptop's: a skewed local clock
// would otherwise promise time the server won't give.
/** The ticking instant and countdown stage of a timed attempt, read against the server's clock. */
export function useAssessmentCountdown({
  timedDueAt,
  serverNow,
}: UseAssessmentCountdownInput): AssessmentCountdownState {
  const now = useServerNow({ serverNow, tickMs: COUNTDOWN_TICK_MS });
  return {
    now,
    stage:
      now === null || timedDueAt === null
        ? null
        : resolveCountdownStage({ dueAt: timedDueAt, now }),
  };
}
