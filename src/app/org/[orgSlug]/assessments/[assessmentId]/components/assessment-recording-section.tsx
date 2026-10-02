import { AssessmentAnswerCard } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-answer-card";
import { RECORDING_GAP_REASON_LABELS } from "@/lib/constants/assessment-recordings";
import {
  AssessmentAnswerCardVariant,
  AssessmentDetailSection,
} from "@/lib/enums/assessments";
import { describeUnrecordedAgentActivity } from "@/lib/helpers/assessment-recordings/describe-recording-coverage";
import { positionOnRecordingClock } from "@/lib/helpers/assessment-recordings/position-on-recording-clock";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { formatTimeOfDay } from "@/lib/helpers/common/format-time-of-day";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type {
  RecordingCoverageReading,
  RecordingGapView,
  RecordingSpan,
} from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentRecordingCardProps = {
  reading: RecordingCoverageReading;
  gaps: readonly RecordingGapView[];
  displayTimeZone: string;
};

type CoverageStripProps = {
  clockWindow: RecordingSpan;
  percent: number;
  gaps: readonly RecordingGapView[];
  displayTimeZone: string;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Static, unlike the player's timeline: the card only shows where the gaps are,
// and seeking waits in the sheet.
function CoverageStrip({
  clockWindow,
  percent,
  gaps,
  displayTimeZone,
}: CoverageStripProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="text-muted-foreground flex flex-wrap justify-between gap-x-3 text-xs">
        <span>
          {formatTimeOfDay({
            value: clockWindow.startedAt,
            timeZone: displayTimeZone,
          })}
        </span>
        <span>
          {formatTimeOfDay({
            value: clockWindow.endedAt,
            timeZone: displayTimeZone,
          })}
        </span>
      </div>
      <div
        role="img"
        aria-label={`Recorded ${percent}% of the clock`}
        className="bg-primary relative h-2 overflow-hidden rounded-full"
      >
        {gaps.map((gap) => {
          const left = positionOnRecordingClock({
            clockWindow,
            atMs: gap.startedAt.getTime(),
          });
          const right = positionOnRecordingClock({
            clockWindow,
            atMs: gap.endedAt.getTime(),
          });

          return (
            <span
              key={gap.startedAt.getTime()}
              title={RECORDING_GAP_REASON_LABELS[gap.reason]}
              className="bg-muted absolute inset-y-0"
              style={{ left: `${left}%`, width: `${right - left}%` }}
            />
          );
        })}
      </div>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The card answers "was it all recorded" with a share and a strip of where it
// was not; the replay and the reason for each gap wait in the sheet.
/** The overview card for the screen recording: its coverage, gaps, and length. */
export function AssessmentRecordingCard({
  reading,
  gaps,
  displayTimeZone,
}: AssessmentRecordingCardProps) {
  if (reading.variant === AssessmentAnswerCardVariant.Pending) {
    return (
      <AssessmentAnswerCard
        variant={AssessmentAnswerCardVariant.Pending}
        section={AssessmentDetailSection.Recording}
        pill={reading.pill}
        note={reading.note}
      />
    );
  }

  const unrecordedLine = describeUnrecordedAgentActivity(
    reading.unrecordedActivity,
  );

  return (
    <AssessmentAnswerCard
      variant={AssessmentAnswerCardVariant.Content}
      section={AssessmentDetailSection.Recording}
      answer={reading.answer}
      pill={reading.pill}
      footnote={
        <>
          {formatDurationMs(reading.recordedMs)} of{" "}
          {formatDurationMs(reading.windowMs)} ·{" "}
          {pluralize(reading.gapCount, "gap")}
          {reading.isStillUploading ? " · final segments may still upload" : null}
        </>
      }
    >
      <CoverageStrip
        clockWindow={reading.clockWindow}
        percent={reading.percent}
        gaps={gaps}
        displayTimeZone={displayTimeZone}
      />
      {unrecordedLine === null ? null : (
        <p className="text-muted-foreground text-xs text-pretty">
          {unrecordedLine}
        </p>
      )}
    </AssessmentAnswerCard>
  );
}
