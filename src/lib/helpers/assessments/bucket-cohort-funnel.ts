import { BRIEF_FUNNEL_OUTCOME_SEGMENTS } from "@/lib/constants/assessments";
import {
  AssessmentClockState,
  AssessmentFormat,
  AssessmentStatus,
  BriefCohortSegment,
  BriefFunnelOutcome,
} from "@/lib/enums/assessments";
import { resolveAssessmentClock } from "@/lib/helpers/assessments/resolve-assessment-clock";
import type {
  AssessmentSummary,
  BriefCohortFunnel,
  BucketCohortFunnelInput,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Collected keys off `submittedAt` before status, since a submitted row can still
// be cancelled; a lapsed invitation keeps `invited`, so only the clock sees it.
/** Where one assessment of a cohort ended up, or where it stands at `now`. */
function toBriefFunnelOutcome(
  assessment: AssessmentSummary,
  now: Date,
): BriefFunnelOutcome {
  if (assessment.milestones.submittedAt !== null) {
    return BriefFunnelOutcome.Collected;
  }

  switch (assessment.status) {
    case AssessmentStatus.Invited:
      return resolveAssessmentClock({
        assessment,
        invitation:
          assessment.invitationExpiresAt === null
            ? null
            : { expiresAt: assessment.invitationExpiresAt },
        now,
      }) === AssessmentClockState.InvitationExpired
        ? BriefFunnelOutcome.InvitationLapsed
        : BriefFunnelOutcome.AwaitingAccept;
    case AssessmentStatus.Accepted:
    case AssessmentStatus.Ready:
      return assessment.format === AssessmentFormat.Timed
        ? BriefFunnelOutcome.AwaitingStart
        : BriefFunnelOutcome.Working;
    case AssessmentStatus.InProgress:
      return BriefFunnelOutcome.Working;
    case AssessmentStatus.Submitted:
    case AssessmentStatus.Completed:
      return BriefFunnelOutcome.Collected;
    case AssessmentStatus.Declined:
      return BriefFunnelOutcome.Declined;
    case AssessmentStatus.Expired:
      return BriefFunnelOutcome.ExpiredUncollected;
    case AssessmentStatus.Cancelled:
      return BriefFunnelOutcome.CancelledBeforeCollection;
  }
}

/** A brief's assessments counted by outcome and split into the Insights list's segments, order kept. */
export function bucketCohortFunnel({
  assessments,
  now,
}: BucketCohortFunnelInput): BriefCohortFunnel {
  const outcomes = assessments.map((assessment) => ({
    assessment,
    outcome: toBriefFunnelOutcome(assessment, now),
  }));
  const countOutcome = (outcome: BriefFunnelOutcome) =>
    outcomes.filter((entry) => entry.outcome === outcome).length;
  const listSegment = (segment: BriefCohortSegment) =>
    outcomes
      .filter((entry) => BRIEF_FUNNEL_OUTCOME_SEGMENTS[entry.outcome] === segment)
      .map((entry) => entry.assessment);

  return {
    counts: {
      [BriefFunnelOutcome.Declined]: countOutcome(BriefFunnelOutcome.Declined),
      [BriefFunnelOutcome.InvitationLapsed]: countOutcome(BriefFunnelOutcome.InvitationLapsed),
      [BriefFunnelOutcome.ExpiredUncollected]: countOutcome(BriefFunnelOutcome.ExpiredUncollected),
      [BriefFunnelOutcome.CancelledBeforeCollection]: countOutcome(
        BriefFunnelOutcome.CancelledBeforeCollection,
      ),
      [BriefFunnelOutcome.AwaitingAccept]: countOutcome(BriefFunnelOutcome.AwaitingAccept),
      [BriefFunnelOutcome.AwaitingStart]: countOutcome(BriefFunnelOutcome.AwaitingStart),
      [BriefFunnelOutcome.Working]: countOutcome(BriefFunnelOutcome.Working),
      [BriefFunnelOutcome.Collected]: countOutcome(BriefFunnelOutcome.Collected),
    },
    segments: {
      [BriefCohortSegment.Collected]: listSegment(BriefCohortSegment.Collected),
      [BriefCohortSegment.InProgress]: listSegment(BriefCohortSegment.InProgress),
      [BriefCohortSegment.DidNotFinish]: listSegment(BriefCohortSegment.DidNotFinish),
    },
  };
}
