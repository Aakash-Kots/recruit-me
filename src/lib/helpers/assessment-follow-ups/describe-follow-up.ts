import { min } from "date-fns";
import {
  AssessmentFollowUpStatus,
  FollowUpQuestionState,
} from "@/lib/enums/assessment-follow-ups";
import { AssessmentAnswerCardVariant } from "@/lib/enums/assessments";
import { StatusTone } from "@/lib/enums/status";
import { resolveFollowUpClosedAt } from "@/lib/helpers/assessment-follow-ups/resolve-follow-up-closed-at";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { formatTimeOfDay } from "@/lib/helpers/common/format-time-of-day";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type {
  DescribeFollowUpInput,
  FollowUpReading,
  ReachedFollowUpChapter,
} from "@/lib/types/assessment-follow-ups";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A follow-up still waiting on the candidate has no take to show, so it reads as
// one line; once begun, the card reports how far through the questions they got.
/** The follow-up card's pill and answer, or the line it waits on. */
export function describeFollowUp({
  pinnedFollowUp,
  followUp,
  chapters,
  displayTimeZone,
  now,
}: DescribeFollowUpInput): FollowUpReading {
  if (followUp === null) {
    const questionCount = pinnedFollowUp?.questionCount ?? 0;
    return {
      variant: AssessmentAnswerCardVariant.Pending,
      pill: { tone: StatusTone.Gray, label: "After submission" },
      note: `Opens when they submit: ${pluralize(questionCount, "question")}, about ${pinnedFollowUp?.totalSuggestedMinutes ?? 0} min.`,
    };
  }

  const dueAt = formatDateTime({ value: followUp.dueAt, timeZone: displayTimeZone });
  if (followUp.startedAt === null) {
    return followUp.status === AssessmentFollowUpStatus.Pending
      ? {
          variant: AssessmentAnswerCardVariant.Pending,
          pill: { tone: StatusTone.Amber, label: "Awaiting candidate" },
          note: `Must begin by ${dueAt}.`,
        }
      : {
          variant: AssessmentAnswerCardVariant.Pending,
          pill: { tone: StatusTone.Gray, label: "Not recorded" },
          note: `The window closed ${dueAt} before they began.`,
        };
  }

  const closedAt = resolveFollowUpClosedAt(followUp);
  const clockWindow = {
    startedAt: followUp.startedAt,
    endedAt: min([closedAt, now]),
  };
  const reachedChapters = chapters.filter(
    (chapter): chapter is ReachedFollowUpChapter =>
      chapter.state === FollowUpQuestionState.Reached,
  );
  const reached = `${reachedChapters.length} of ${followUp.questionCount}`;
  const takenMs =
    clockWindow.endedAt.getTime() - clockWindow.startedAt.getTime();
  const shared = {
    variant: AssessmentAnswerCardVariant.Content,
    clockWindow,
    reachedChapters,
  } as const;

  switch (followUp.status) {
    case AssessmentFollowUpStatus.Pending:
    case AssessmentFollowUpStatus.InProgress:
      return {
        ...shared,
        pill: { tone: StatusTone.Green, label: "Live" },
        answer: `On question ${reached}.`,
        footnote: `Began ${formatTimeOfDay({ value: followUp.startedAt, timeZone: displayTimeZone })} · closes by ${formatTimeOfDay({ value: closedAt, timeZone: displayTimeZone })}`,
      };
    case AssessmentFollowUpStatus.Completed:
      return {
        ...shared,
        pill: { tone: StatusTone.Purple, label: "Complete" },
        answer: `Answered ${reached} questions.`,
        footnote: `${formatDurationMs(takenMs)} of about ${followUp.totalSuggestedMinutes} min suggested · finished ${formatCalendarDate(closedAt)}`,
      };
    case AssessmentFollowUpStatus.Expired:
      return {
        ...shared,
        pill: { tone: StatusTone.Red, label: "Ran out of time" },
        answer: `Reached ${reached} questions before the time ran out.`,
        footnote: `${formatDurationMs(takenMs)} · closed ${formatCalendarDate(closedAt)}`,
      };
  }
}
