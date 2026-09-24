import { describe, expect, test } from "vitest";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { CallStatus } from "@/lib/enums/calls";
import { buildOverviewStats } from "@/lib/helpers/organizations/build-overview-stats";
import {
  buildAssessment,
  buildCallRow,
} from "./_build-overview-inputs";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NOW = new Date("2026-09-10T12:00:00Z");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildOverviewStats", () => {
  test("passes the active candidate count through", () => {
    expect(
      buildOverviewStats({
        activeCandidateCount: 7,
        assessments: [],
        calls: [],
        now: NOW,
      }).activeCandidateCount,
    ).toBe(7);
  });

  test("counts a submitted assessment as awaiting review and never as live", () => {
    const stats = buildOverviewStats({
      activeCandidateCount: 0,
      assessments: [
        buildAssessment({ id: "a1", status: AssessmentStatus.Invited }),
        buildAssessment({ id: "a2", status: AssessmentStatus.Accepted }),
        buildAssessment({ id: "a3", status: AssessmentStatus.InProgress }),
        buildAssessment({ id: "a4", status: AssessmentStatus.Submitted }),
        buildAssessment({ id: "a5", status: AssessmentStatus.Completed }),
        buildAssessment({ id: "a6", status: AssessmentStatus.Expired }),
      ],
      calls: [],
      now: NOW,
    });
    expect(stats.liveAssessmentCount).toBe(3);
    expect(stats.awaitingReviewCount).toBe(1);
  });

  test("counts scheduled calls from now up to seven days ahead", () => {
    const stats = buildOverviewStats({
      activeCandidateCount: 0,
      assessments: [],
      calls: [
        buildCallRow({ callId: "now", status: CallStatus.Scheduled, scheduledAt: NOW }),
        buildCallRow({
          callId: "last-moment",
          status: CallStatus.Scheduled,
          scheduledAt: new Date("2026-09-17T11:59:59Z"),
        }),
        buildCallRow({
          callId: "window-end",
          status: CallStatus.Scheduled,
          scheduledAt: new Date("2026-09-17T12:00:00Z"),
        }),
        buildCallRow({
          callId: "past",
          status: CallStatus.Scheduled,
          scheduledAt: new Date("2026-09-10T11:59:59Z"),
        }),
        buildCallRow({
          callId: "cancelled",
          status: CallStatus.Cancelled,
          scheduledAt: new Date("2026-09-11T12:00:00Z"),
        }),
      ],
      now: NOW,
    });
    expect(stats.upcomingCallCount).toBe(2);
  });
});
