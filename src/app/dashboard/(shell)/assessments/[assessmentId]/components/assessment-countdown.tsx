"use client";

import { Timer } from "@phosphor-icons/react";
import { useServerNow } from "@/hooks/use-server-now";
import { AssessmentCountdownStage } from "@/lib/enums/assessments";
import { resolveCountdownStage } from "@/lib/helpers/assessments/resolve-countdown-stage";
import { formatCountdown } from "@/lib/helpers/common/format-countdown";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { Alert, AlertDescription } from "@/shadcn-components/alert";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentCountdownProps = {
  dueAt: Date;
  serverNow: Date;
  displayTimeZone: string;
};

type CountdownStageMessageProps = {
  stage: AssessmentCountdownStage;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const COUNTDOWN_TICK_MS = 1_000;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CountdownStageMessage({ stage }: CountdownStageMessageProps) {
  switch (stage) {
    case AssessmentCountdownStage.Running:
      return (
        <p className="text-muted-foreground text-sm text-pretty">
          The clock can&apos;t be paused. Your last pushed commit on the default
          branch when time runs out is your submission.
        </p>
      );
    case AssessmentCountdownStage.Warning:
      return (
        <Alert>
          <AlertDescription>
            15 minutes left. Push your work now; only pushed commits are
            collected.
          </AlertDescription>
        </Alert>
      );
    case AssessmentCountdownStage.Urgent:
      return (
        <Alert variant="destructive">
          <AlertDescription>5 minutes left. Push now.</AlertDescription>
        </Alert>
      );
    case AssessmentCountdownStage.TimeUp:
      return (
        <p className="text-sm font-medium">Time&apos;s up. Collecting your work…</p>
      );
  }
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Counts against the server's clock, not the laptop's: a skewed local clock
// would otherwise promise time the server won't give.
/** A sticky countdown to a timed assessment's time-up, with a message for how close it is. */
export function AssessmentCountdown({
  dueAt,
  serverNow,
  displayTimeZone,
}: AssessmentCountdownProps) {
  const now = useServerNow({ serverNow, tickMs: COUNTDOWN_TICK_MS });
  const stage =
    now === null
      ? AssessmentCountdownStage.Running
      : resolveCountdownStage({ dueAt, now });

  return (
    <div className="bg-background/95 sticky top-0 z-10 flex flex-col gap-3 border-b py-3 backdrop-blur">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="flex items-center gap-2">
          <Timer aria-hidden className="text-muted-foreground size-5 self-center" />
          <span className="font-mono text-2xl font-semibold tabular-nums">
            {now === null
              ? "--:--"
              : formatCountdown((dueAt.getTime() - now.getTime()) / 1000)}
          </span>
          <span className="text-muted-foreground text-sm">left</span>
        </span>
        <span className="text-muted-foreground text-xs">
          Time up at {formatDateTime({ value: dueAt, timeZone: displayTimeZone })}
        </span>
      </div>
      <div aria-live="polite">
        <CountdownStageMessage stage={stage} />
      </div>
    </div>
  );
}
