"use client";

import { Timer } from "@phosphor-icons/react";
import { useAssessmentCountdown } from "@/hooks/use-assessment-countdown";
import { useAssessmentRecordingSession } from "@/hooks/use-assessment-recording-session";
import { RecorderStatus } from "@/lib/enums/assessment-recordings";
import { AssessmentCountdownStage } from "@/lib/enums/assessments";
import { cn } from "@/lib/helpers/common/cn";
import { formatCountdown } from "@/lib/helpers/common/format-countdown";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shadcn-components/tooltip";
import { MicLevelMeter } from "@/shared-components/mic-level-meter";
import { useAssessmentRecordingStore } from "@/stores/assessment-recording-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentWorkBarProps = {
  /** A timed attempt's time-up, or null for a take-home with no running clock. */
  timedDueAt: Date | null;
  serverNow: Date;
  displayTimeZone: string;
};

type RecordingIndicatorProps = {
  /** The server's current instant; null until mounted. */
  now: Date | null;
};

type TimerPillProps = {
  dueAt: Date;
  now: Date | null;
  stage: AssessmentCountdownStage | null;
  displayTimeZone: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TIMER_PILL_STAGE_CLASSES: Record<AssessmentCountdownStage, string> = {
  [AssessmentCountdownStage.Running]: "bg-muted text-foreground",
  [AssessmentCountdownStage.Warning]: "bg-status-amber-muted text-status-amber",
  [AssessmentCountdownStage.Urgent]: "bg-destructive/10 text-destructive",
  [AssessmentCountdownStage.TimeUp]: "bg-destructive/10 text-destructive",
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Only a capturing take shows here; a lost one is the resume gate's to show.
function RecordingIndicator({ now }: RecordingIndicatorProps) {
  const recorder = useAssessmentRecordingSession();
  const screenStream = useAssessmentRecordingStore(
    (state) => state.screenStream,
  );
  if (
    recorder?.status !== RecorderStatus.Recording ||
    recorder.takeStartedAt === null ||
    screenStream === null
  ) {
    return null;
  }

  return (
    <span className="border-border flex items-center gap-2 rounded-full border px-3 py-1">
      <span
        aria-hidden
        className="bg-destructive size-2 shrink-0 rounded-full motion-safe:animate-pulse"
      />
      <span className="text-destructive text-xs font-semibold">REC</span>
      <span className="text-muted-foreground font-mono text-xs tabular-nums">
        {now === null
          ? "--:--"
          : formatCountdown(
              (now.getTime() - recorder.takeStartedAt.getTime()) / 1000,
            )}
      </span>
      <MicLevelMeter
        stream={screenStream}
        className="hidden w-12 flex-none sm:block"
      />
    </span>
  );
}

function TimerPill({ dueAt, now, stage, displayTimeZone }: TimerPillProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          aria-live="off"
          className={cn(
            "flex items-center gap-1.5 rounded-full px-3 py-1 transition-colors",
            TIMER_PILL_STAGE_CLASSES[stage ?? AssessmentCountdownStage.Running],
          )}
        >
          <Timer aria-hidden className="size-4" />
          {stage === AssessmentCountdownStage.TimeUp ? (
            <span className="text-sm font-semibold">Time&apos;s up</span>
          ) : (
            <>
              <span className="font-mono text-sm font-semibold tabular-nums">
                {now === null
                  ? "--:--"
                  : formatCountdown((dueAt.getTime() - now.getTime()) / 1000)}
              </span>
              <span className="text-xs opacity-80">left</span>
            </>
          )}
        </span>
      </TooltipTrigger>
      <TooltipContent>
        Time up at {formatDateTime({ value: dueAt, timeZone: displayTimeZone })}
      </TooltipContent>
    </Tooltip>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The page's own heading names the assessment, so the bar carries only what must
// stay in view while scrolling; the stage's message lives in the submit footer.
/** The pinned header of a working assessment: whether it records, and the time left. */
export function AssessmentWorkBar({
  timedDueAt,
  serverNow,
  displayTimeZone,
}: AssessmentWorkBarProps) {
  const { now, stage } = useAssessmentCountdown({ timedDueAt, serverNow });

  return (
    <div className="flex w-full items-center justify-end gap-2">
      <RecordingIndicator now={now} />
      {timedDueAt === null ? null : (
        <TimerPill
          dueAt={timedDueAt}
          now={now}
          stage={stage}
          displayTimeZone={displayTimeZone}
        />
      )}
    </div>
  );
}
