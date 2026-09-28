import { AssessmentAnswerCard } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-answer-card";
import {
  AssessmentAnswerCardVariant,
  AssessmentDetailSection,
} from "@/lib/enums/assessments";
import { positionOnRecordingClock } from "@/lib/helpers/assessment-recordings/position-on-recording-clock";
import { formatTimeOfDay } from "@/lib/helpers/common/format-time-of-day";
import type {
  FollowUpReading,
  ReachedFollowUpChapter,
} from "@/lib/types/assessment-follow-ups";
import type { RecordingSpan } from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentFollowUpCardProps = {
  reading: FollowUpReading;
  displayTimeZone: string;
};

type ChapterStripProps = {
  clockWindow: RecordingSpan;
  chapters: readonly ReachedFollowUpChapter[];
  displayTimeZone: string;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Static, like the recording card's strip: it shows how the take split across
// the questions, and seeking to one waits in the sheet.
function ChapterStrip({
  clockWindow,
  chapters,
  displayTimeZone,
}: ChapterStripProps) {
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
        aria-label={`Time spent on ${chapters.length} questions`}
        className="bg-muted relative h-2 overflow-hidden rounded-full"
      >
        {chapters.map((chapter) => {
          const left = positionOnRecordingClock({
            clockWindow,
            atMs: chapter.startedAt.getTime(),
          });
          const right = positionOnRecordingClock({
            clockWindow,
            atMs: chapter.endedAt.getTime(),
          });

          return (
            <span
              key={chapter.questionId}
              title={`Question ${chapter.position}`}
              className="bg-primary border-card absolute inset-y-0 border-l-2 first:border-l-0"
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

// The card answers "how far did they get" with a count and a strip of how long
// each question took; the replay, prompts and edits wait in the sheet.
/** The overview card for the recorded follow-up: its status, progress, and length. */
export function AssessmentFollowUpCard({
  reading,
  displayTimeZone,
}: AssessmentFollowUpCardProps) {
  if (reading.variant === AssessmentAnswerCardVariant.Pending) {
    return (
      <AssessmentAnswerCard
        variant={AssessmentAnswerCardVariant.Pending}
        section={AssessmentDetailSection.FollowUp}
        pill={reading.pill}
        note={reading.note}
      />
    );
  }

  return (
    <AssessmentAnswerCard
      variant={AssessmentAnswerCardVariant.Content}
      section={AssessmentDetailSection.FollowUp}
      answer={reading.answer}
      pill={reading.pill}
      footnote={reading.footnote}
    >
      <ChapterStrip
        clockWindow={reading.clockWindow}
        chapters={reading.reachedChapters}
        displayTimeZone={displayTimeZone}
      />
    </AssessmentAnswerCard>
  );
}
