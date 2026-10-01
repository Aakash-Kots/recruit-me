import {
  AssessmentEnvironment,
  AssessmentFormat,
  AssessmentKind,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import type { AssessmentMilestones, AssessmentSummary } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildCohortAssessmentInput = Partial<
  Omit<AssessmentSummary, "milestones" | "kind" | "environment">
> & {
  environment?: AssessmentEnvironment;
  milestones?: Partial<AssessmentMilestones>;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One assessment of a brief's cohort with test defaults: an invited take-home. */
export function buildCohortAssessment({
  milestones,
  ...overrides
}: BuildCohortAssessmentInput = {}): AssessmentSummary {
  return {
    id: "assessment-1",
    roleCandidateId: "role-candidate-1",
    status: AssessmentStatus.Invited,
    roleAssessmentId: "role-assessment-1",
    briefTitle: "Rate limiter",
    roleAssessmentVersion: 1,
    expectedHours: 4,
    candidateName: "Ada Park",
    kind: AssessmentKind.Code,
    environment: AssessmentEnvironment.Local,
    format: AssessmentFormat.TakeHome,
    dueAt: null,
    startBy: null,
    isOverdue: false,
    collectionReason: null,
    invitationExpiresAt: null,
    displayTimeZone: "UTC",
    updatedAt: new Date("2026-09-01T00:00:00Z"),
    ...overrides,
    milestones: {
      invitedAt: new Date("2026-09-01T00:00:00Z"),
      acceptedAt: null,
      startedAt: null,
      submittedAt: null,
      completedAt: null,
      closedAt: null,
      ...milestones,
    },
  };
}
