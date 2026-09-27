import {
  AssessmentEnvironment,
  AssessmentFormat,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import type { AssessmentSummary } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildAssessmentInput = {
  id: string;
  status: AssessmentStatus;
  isOverdue?: boolean;
  dueAt?: Date | null;
  startBy?: Date | null;
  invitationExpiresAt?: Date | null;
  submittedAt?: Date | null;
  updatedAt?: Date;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** An issued assessment with test defaults; only the fields the overview reads vary. */
export function buildAssessment({
  id,
  status,
  isOverdue = false,
  dueAt = null,
  startBy = null,
  invitationExpiresAt = null,
  submittedAt = null,
  updatedAt = new Date("2026-09-01T00:00:00Z"),
}: BuildAssessmentInput): AssessmentSummary {
  return {
    id,
    leadId: "lead-1",
    status,
    briefId: "brief-1",
    roleAssessmentId: "role-assessment-1",
    briefTitle: "Rate limiter",
    briefVersion: 1,
    expectedHours: 4,
    candidateName: `Candidate ${id}`,
    environment: AssessmentEnvironment.Local,
    format: AssessmentFormat.TakeHome,
    dueAt,
    startBy,
    isOverdue,
    collectionReason: null,
    invitationExpiresAt,
    displayTimeZone: "UTC",
    milestones: {
      invitedAt: new Date("2026-08-20T00:00:00Z"),
      acceptedAt: null,
      startedAt: null,
      submittedAt,
      completedAt: null,
      closedAt: null,
    },
    updatedAt,
  };
}
