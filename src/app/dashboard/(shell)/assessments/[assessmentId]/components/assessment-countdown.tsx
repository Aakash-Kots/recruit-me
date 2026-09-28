"use client";

import { Timer } from "@phosphor-icons/react";
import { MicLevelMeter } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/mic-level-meter";
import { useAssessmentRecordingSession } from "@/hooks/use-assessment-recording-session";
import { useServerNow } from "@/hooks/use-server-now";
import { RecorderStatus } from "@/lib/enums/assessment-recordings";
import { AssessmentCountdownStage } from "@/lib/enums/assessments";
import { resolveCountdownStage } from "@/lib/helpers/assessments/resolve-countdown-stage";
import { formatCountdown } from "@/lib/helpers/common/format-countdown";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { useAssessmentRecordingStore } from "@/stores/assessment-recording-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentCountdownProps = {
  dueAt: Date;
  serverNow: Date;
  displayTimeZone: string;
};

type RecordingIndicatorProps = {
  /** The server's current instant; null until mounted. */
  now: Date | null;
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

// Only a capturing take shows here; a lost one is the resume gate's to show.
function RecordingIndicator({ now }: RecordingIndicatorProps) {
  const recorder = useAssessmentRecordingSession();
  const screenStream = useAssessmentRecordingStore((state) => state.screenStream);
  if (
    recorder?.status !== RecorderStatus.Recording ||
    recorder.takeStartedAt === null ||
    screenStream === null
  ) {
    return null;
  }

  return (
    <span className="flex items-center gap-2">
      <span
        aria-hidden
        className="bg-destructive size-2.5 shrink-0 rounded-full motion-safe:animate-pulse"
      />
      <span className="text-destructive text-xs font-semibold">Recording</span>
      <span className="text-muted-foreground font-mono text-xs tabular-nums">
        {now === null
          ? "--:--"
          : formatCountdown((now.getTime() - recorder.takeStartedAt.getTime()) / 1000)}
      </span>
      <MicLevelMeter stream={screenStream} className="w-16 flex-none" />
    </span>
  );
}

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
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <RecordingIndicator now={now} />
          <span className="text-muted-foreground text-xs">
            Time up at {formatDateTime({ value: dueAt, timeZone: displayTimeZone })}
          </span>
        </span>
      </div>
      <div aria-live="polite">
        <CountdownStageMessage stage={stage} />
      </div>
    </div>
  );
}
