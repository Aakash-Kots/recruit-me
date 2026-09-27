import { describe, expect, test } from "vitest";
import {
  AssessmentFormat,
  AssessmentStatus,
  BriefCohortSegment,
  BriefFunnelOutcome,
} from "@/lib/enums/assessments";
import { bucketCohortFunnel } from "@/lib/helpers/assessments/bucket-cohort-funnel";
import { buildCohortAssessment } from "./_build-cohort-assessment";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NOW = new Date("2026-09-20T12:00:00Z");

const SUBMITTED_AT = new Date("2026-09-10T12:00:00Z");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("bucketCohortFunnel", () => {
  test("counts a submitted row as collected even after it was cancelled", () => {
    const { counts, segments } = bucketCohortFunnel({
      assessments: [
        buildCohortAssessment({
          status: AssessmentStatus.Cancelled,
          milestones: { submittedAt: SUBMITTED_AT },
        }),
      ],
      now: NOW,
    });

    expect(counts[BriefFunnelOutcome.Collected]).toBe(1);
    expect(counts[BriefFunnelOutcome.CancelledBeforeCollection]).toBe(0);
    expect(segments[BriefCohortSegment.Collected]).toHaveLength(1);
  });

  test("reads a still-invited row past its expiry as a lapsed invitation", () => {
    const { counts, segments } = bucketCohortFunnel({
      assessments: [
        buildCohortAssessment({
          id: "lapsed",
          invitationExpiresAt: new Date("2026-09-19T12:00:00Z"),
        }),
        buildCohortAssessment({
          id: "waiting",
          invitationExpiresAt: new Date("2026-09-21T12:00:00Z"),
        }),
      ],
      now: NOW,
    });

    expect(counts[BriefFunnelOutcome.InvitationLapsed]).toBe(1);
    expect(counts[BriefFunnelOutcome.AwaitingAccept]).toBe(1);
    expect(segments[BriefCohortSegment.DidNotFinish].map((entry) => entry.id)).toEqual([
      "lapsed",
    ]);
    expect(segments[BriefCohortSegment.InProgress].map((entry) => entry.id)).toEqual([
      "waiting",
    ]);
  });

  test("puts an accepted timed row at awaiting start and a take-home at working", () => {
    const { counts } = bucketCohortFunnel({
      assessments: [
        buildCohortAssessment({
          status: AssessmentStatus.Ready,
          format: AssessmentFormat.Timed,
        }),
        buildCohortAssessment({ status: AssessmentStatus.Accepted }),
        buildCohortAssessment({ status: AssessmentStatus.InProgress }),
      ],
      now: NOW,
    });

    expect(counts[BriefFunnelOutcome.AwaitingStart]).toBe(1);
    expect(counts[BriefFunnelOutcome.Working]).toBe(2);
  });

  test("splits the unfinished outcomes and keeps the input order in each segment", () => {
    const { counts, segments } = bucketCohortFunnel({
      assessments: [
        buildCohortAssessment({ id: "declined", status: AssessmentStatus.Declined }),
        buildCohortAssessment({ id: "expired", status: AssessmentStatus.Expired }),
        buildCohortAssessment({ id: "cancelled", status: AssessmentStatus.Cancelled }),
      ],
      now: NOW,
    });

    expect(counts[BriefFunnelOutcome.Declined]).toBe(1);
    expect(counts[BriefFunnelOutcome.ExpiredUncollected]).toBe(1);
    expect(counts[BriefFunnelOutcome.CancelledBeforeCollection]).toBe(1);
    expect(segments[BriefCohortSegment.DidNotFinish].map((entry) => entry.id)).toEqual([
      "declined",
      "expired",
      "cancelled",
    ]);
  });
});
