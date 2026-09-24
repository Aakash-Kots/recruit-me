import {
  AssessmentStatus,
  AssessmentTimeWindowKind,
  PullRequestCiVerdict,
} from "@/lib/enums/assessments";
import { StatusTone } from "@/lib/enums/status";
import { formatTimeDistance } from "@/lib/helpers/common/format-time-distance";
import type {
  DeliveryReading,
  DescribeDeliveryInput,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CHECKS_PHRASES: Record<PullRequestCiVerdict, string> = {
  [PullRequestCiVerdict.Passing]: " with passing checks",
  [PullRequestCiVerdict.Failing]: " with failing checks",
  [PullRequestCiVerdict.Running]: " with checks still running",
  [PullRequestCiVerdict.NoRuns]: "",
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Reads the time window rather than the raw dates so the pill, the bar, and the
// sentence always agree on whether the work was late.
/** An assessment's delivery as the delivered card's pill and its opening sentence. */
export function describeDelivery({
  status,
  timeWindow,
  submittedPullRequest,
}: DescribeDeliveryInput): DeliveryReading {
  const submission =
    submittedPullRequest === null
      ? "Submitted"
      : `Submitted PR #${submittedPullRequest.number}${CHECKS_PHRASES[submittedPullRequest.ciVerdict]}`;

  if (timeWindow === null) {
    switch (status) {
      case AssessmentStatus.Invited:
        return {
          headline: "They have not accepted yet.",
          pill: { tone: StatusTone.Gray, label: "Not started" },
        };
      case AssessmentStatus.Accepted:
      case AssessmentStatus.InProgress:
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
