import {
  AssessmentCollectionReason,
  AssessmentFormat,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { isDeadlinePassed } from "@/lib/helpers/assessments/is-deadline-passed";
import { formatTimeDistance } from "@/lib/helpers/common/format-time-distance";
import { formatTimeOfDay } from "@/lib/helpers/common/format-time-of-day";
import type { DescribeAssessmentListTimingInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Null leaves the row's own "due …" or "start by …" line in place; only a timed
// row that has started has anything more precise to say.
/** A timed list row's timing line, "Started 2:02 PM PDT · 38 minutes left", or null. */
export function describeAssessmentListTiming({
  assessment,
  now,
}: DescribeAssessmentListTimingInput): string | null {
  const { status, format, dueAt, milestones, collectionReason, displayTimeZone } =
    assessment;
  if (format !== AssessmentFormat.Timed) return null;

  switch (status) {
    case AssessmentStatus.InProgress: {
      if (milestones.startedAt === null) return null;
      const started = `Started ${formatTimeOfDay({ value: milestones.startedAt, timeZone: displayTimeZone })}`;
      if (now === null || dueAt === null) return started;
      return isDeadlinePassed({ deadline: dueAt, now })
        ? `${started} · time up, collecting`
        : `${started} · ${formatTimeDistance({ from: now, to: dueAt })} left`;
    }
    case AssessmentStatus.Submitted:
    case AssessmentStatus.Completed: {
      if (collectionReason === AssessmentCollectionReason.TimeExpired) {
        return "Collected at time-up";
      }
      const { submittedAt } = milestones;
      if (submittedAt === null || dueAt === null) return null;
      // A submit the server received inside the grace still counts as on time.
      return isDeadlinePassed({ deadline: dueAt, now: submittedAt })
        ? "Submitted at time-up"
        : `Submitted with ${formatTimeDistance({ from: submittedAt, to: dueAt })} left`;
    }
    default:
      return null;
  }
}
