import { describe, expect, test } from "vitest";
import { AssessmentStatus } from "@/lib/enums/assessments";
import {
  RoleCandidateAssessmentMilestone,
  RoleCandidateStatus,
  RoleCandidateTimelineEntryKind,
} from "@/lib/enums/role-candidates";
import { buildRoleCandidateTimeline } from "@/lib/helpers/role-candidates/build-role-candidate-timeline";
import type { RoleCandidateTimelineRoleCandidate } from "@/lib/types/role-candidates";
import { buildCohortAssessment } from "../assessments/_build-cohort-assessment";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ACTIVE_ROLE_CANDIDATE: RoleCandidateTimelineRoleCandidate = {
  roleCandidateId: "role-candidate-1",
  status: RoleCandidateStatus.Active,
  createdByName: "Rae",
  createdAt: new Date("2026-08-30T10:00:00Z"),
  updatedAt: new Date("2026-08-30T10:00:00Z"),
};

const SUBMITTED_ASSESSMENT = buildCohortAssessment({
  id: "assessment-1",
  status: AssessmentStatus.Submitted,
  briefTitle: "Rate limiter",
  milestones: {
    invitedAt: new Date("2026-09-01T10:00:00Z"),
    acceptedAt: new Date("2026-09-01T11:00:00Z"),
    startedAt: new Date("2026-09-02T10:00:00Z"),
    submittedAt: new Date("2026-09-03T10:00:00Z"),
  },
});

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildRoleCandidateTimeline", () => {
  test("an active role candidate with no assessments has only its arrival", () => {
    expect(buildRoleCandidateTimeline({ roleCandidate: ACTIVE_ROLE_CANDIDATE, assessments: [] })).toEqual([
      {
        id: "role-candidate-1:created",
        kind: RoleCandidateTimelineEntryKind.Created,
        occurredAt: ACTIVE_ROLE_CANDIDATE.createdAt,
        actorName: "Rae",
      },
    ]);
  });

  test("an assessment contributes one entry per milestone it has reached", () => {
    const entries = buildRoleCandidateTimeline({
      roleCandidate: ACTIVE_ROLE_CANDIDATE,
      assessments: [SUBMITTED_ASSESSMENT],
    });

    expect(
      entries.flatMap((entry) =>
        entry.kind === RoleCandidateTimelineEntryKind.Assessment ? [entry.milestone] : [],
      ),
    ).toEqual([
      RoleCandidateAssessmentMilestone.Submitted,
      RoleCandidateAssessmentMilestone.Started,
      RoleCandidateAssessmentMilestone.Sent,
    ]);
    expect(entries[0]).toEqual({
      id: "assessment-1:submitted",
      kind: RoleCandidateTimelineEntryKind.Assessment,
      occurredAt: SUBMITTED_ASSESSMENT.milestones.submittedAt,
      assessmentId: "assessment-1",
      briefTitle: "Rate limiter",
      milestone: RoleCandidateAssessmentMilestone.Submitted,
    });
  });

  test("a decided role candidate adds its decision, dated by the role candidate's last update", () => {
    const decidedAt = new Date("2026-09-05T10:00:00Z");
    const [newest] = buildRoleCandidateTimeline({
      roleCandidate: { ...ACTIVE_ROLE_CANDIDATE, status: RoleCandidateStatus.Hired, updatedAt: decidedAt },
      assessments: [SUBMITTED_ASSESSMENT],
    });

    expect(newest).toEqual({
      id: "role-candidate-1:status",
      kind: RoleCandidateTimelineEntryKind.StatusChanged,
      occurredAt: decidedAt,
      status: RoleCandidateStatus.Hired,
    });
  });

  test("orders the newest entry first across the role candidate and its assessments", () => {
    const entries = buildRoleCandidateTimeline({
      roleCandidate: ACTIVE_ROLE_CANDIDATE,
      assessments: [SUBMITTED_ASSESSMENT],
    });

    expect(entries.map((entry) => entry.id)).toEqual([
      "assessment-1:submitted",
      "assessment-1:started",
      "assessment-1:sent",
      "role-candidate-1:created",
    ]);
  });
});
