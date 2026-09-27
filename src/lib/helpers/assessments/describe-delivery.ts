import { SHORT_SHA_LENGTH } from "@/lib/constants/github";
import {
  AssessmentCollectionReason,
  AssessmentFormat,
  AssessmentStatus,
  AssessmentTimeWindowKind,
} from "@/lib/enums/assessments";
import { StatusTone } from "@/lib/enums/status";
import { formatTimeDistance } from "@/lib/helpers/common/format-time-distance";
import type {
  AssessmentTimeWindow,
  DeliveryReading,
  DescribeDeliveryInput,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DescribeTimedWindowInput = {
  timeWindow: AssessmentTimeWindow;
  submission: string;
  collectionReason: AssessmentCollectionReason | null;
  /** The gap between the marker and time-up, either way round. */
  gap: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A timed row past time-up is collected, never late: inside the grace the job is
// about to collect it, and a submit the server received there still counts.
function describeTimedWindow({
  timeWindow,
  submission,
  collectionReason,
  gap,
}: DescribeTimedWindowInput): DeliveryReading | null {
  const { kind, startAt, markerAt, isOverrun } = timeWindow;
  switch (kind) {
    case AssessmentTimeWindowKind.Working:
      return isOverrun
        ? {
            headline: "Time is up; collecting their work.",
            pill: { tone: StatusTone.Gray, label: "Collecting" },
          }
        : {
            headline: `Started ${formatTimeDistance({ from: startAt, to: markerAt })} ago; ${gap} left.`,
            pill: { tone: StatusTone.Green, label: "On the clock" },
          };
    case AssessmentTimeWindowKind.Delivered:
      if (collectionReason === AssessmentCollectionReason.TimeExpired) {
        return {
          headline: `${submission}, collected at time-up.`,
          pill: { tone: StatusTone.Gray, label: "Collected at time-up" },
        };
      }
      return {
        headline: isOverrun
          ? `${submission}, at time-up.`
          : `${submission}, ${gap} before time-up.`,
        pill: { tone: StatusTone.Green, label: "On time" },
      };
    default:
      return null;
  }
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Reads the time window rather than the raw dates so the pill, the bar, and the
// sentence always agree on whether the work was late.
/** An assessment's delivery as the delivered card's pill and its opening sentence. */
export function describeDelivery({
  status,
  format,
  collectionReason,
  timeWindow,
  submittedCommit,
  isEmptySubmission,
}: DescribeDeliveryInput): DeliveryReading {
  // An empty submission leads with it, ahead of any timing clause: the baseline
  // commit's SHA would only look like work.
  const submission = isEmptySubmission
    ? "Submitted: no changes"
    : submittedCommit === null
      ? "Submitted"
      : `Submitted at commit ${submittedCommit.sha.slice(0, SHORT_SHA_LENGTH)}`;

  if (timeWindow === null) {
    switch (status) {
      case AssessmentStatus.Invited:
        return {
          headline: "They have not accepted yet.",
          pill: { tone: StatusTone.Gray, label: "Not started" },
        };
      case AssessmentStatus.Ready:
        return {
          headline: "Ready, waiting for them to press Start.",
          pill: { tone: StatusTone.Gray, label: "Not started" },
        };
      case AssessmentStatus.Accepted:
      case AssessmentStatus.InProgress:
        // A timed row has no window until Start; before that it is being set up.
        if (
          status === AssessmentStatus.Accepted &&
          format === AssessmentFormat.Timed
        ) {
          return {
            headline: "Accepted; their repository is being set up.",
            pill: { tone: StatusTone.Gray, label: "Not started" },
          };
        }
        return {
          headline: "Working, with no due date set.",
          pill: { tone: StatusTone.Green, label: "In progress" },
        };
      case AssessmentStatus.Submitted:
      case AssessmentStatus.Completed:
        return {
          headline: `${submission}.`,
          pill: { tone: StatusTone.Green, label: "Submitted" },
        };
      default:
        return {
          headline: "Nothing was delivered.",
          pill: { tone: StatusTone.Gray, label: "Nothing delivered" },
        };
    }
  }

  const { kind, endAt, markerAt, isOverrun, dayNumber, dayCount } = timeWindow;
  const gap = isOverrun
    ? formatTimeDistance({ from: endAt, to: markerAt })
    : formatTimeDistance({ from: markerAt, to: endAt });

  if (format === AssessmentFormat.Timed) {
    const timedReading = describeTimedWindow({
      timeWindow,
      submission,
      collectionReason,
      gap,
    });
    if (timedReading !== null) return timedReading;
  }

  switch (kind) {
    case AssessmentTimeWindowKind.Invitation:
      return isOverrun
        ? {
            headline: `The invitation lapsed ${gap} ago.`,
            pill: { tone: StatusTone.Gray, label: "Invite lapsed" },
          }
        : {
            headline: `They have not accepted yet; the invitation expires in ${gap}.`,
            pill: { tone: StatusTone.Gray, label: "Not started" },
          };
    case AssessmentTimeWindowKind.Working:
      return isOverrun
        ? {
            headline: `Overdue by ${gap}, with nothing submitted.`,
            pill: { tone: StatusTone.Red, label: "Overdue" },
          }
        : {
            headline: `On day ${dayNumber} of ${dayCount}, due in ${gap}.`,
            pill: { tone: StatusTone.Green, label: "On track" },
          };
    case AssessmentTimeWindowKind.Delivered:
      return isOverrun
        ? {
            headline: `${submission}, ${gap} late.`,
            pill: { tone: StatusTone.Amber, label: "Late" },
          }
        : {
            headline: `${submission}, ${gap} early.`,
            pill: { tone: StatusTone.Green, label: "On time" },
          };
  }
}
