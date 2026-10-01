"use client";

import { useServerNow } from "@/hooks/use-server-now";
import { formatCountdown } from "@/lib/helpers/common/format-countdown";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordingResumeTimeLeftProps = {
  dueAt: Date;
  serverNow: Date;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const RESUME_TICK_MS = 1_000;

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The time left on a running attempt, shown while the candidate re-shares to resume recording. */
export function RecordingResumeTimeLeft({
  dueAt,
  serverNow,
}: RecordingResumeTimeLeftProps) {
  const now = useServerNow({ serverNow, tickMs: RESUME_TICK_MS });
  return (
    <p className="text-muted-foreground text-center text-xs text-pretty">
      <span className="text-foreground font-mono font-medium tabular-nums">
        {now === null
          ? "--:--"
          : formatCountdown((dueAt.getTime() - now.getTime()) / 1000)}
      </span>{" "}
      left. The clock keeps running while you&apos;re not recording.
    </p>
  );
}
