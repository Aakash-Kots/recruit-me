import { AssessmentEval } from "@/lib/enums/assessment-evals";
import {
  AssessmentBriefStatus,
  AssessmentEnvironment,
  AssessmentFormat,
} from "@/lib/enums/assessments";
import { LeadStatus } from "@/lib/enums/leads";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";
import type { RoleCandidate } from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One brief with test defaults: an active take-home. */
export function buildRoleBrief(
  overrides: Partial<AssessmentBriefSummary> = {},
): AssessmentBriefSummary {
  return {
    id: "brief-1",
    title: "Rate limiter",
    status: AssessmentBriefStatus.Active,
    expectedHours: 4,
    deadlineDays: 5,
    stackTags: [],
    templateRepositoryFullName: null,
    environment: AssessmentEnvironment.Local,
    format: AssessmentFormat.TakeHome,
    timeLimitMinutes: null,
    startWindowHours: null,
    enabledEvals: [AssessmentEval.CodeQuality],
    version: 1,
    firstIssuedAt: null,
    updatedAt: new Date("2026-09-01T00:00:00Z"),
    ...overrides,
  };
}

/** One of a role's candidates with test defaults: an active lead with no assessments. */
export function buildRoleCandidate(
  overrides: Partial<RoleCandidate> = {},
): RoleCandidate {
  return {
    leadId: "lead-1",
    candidate: {
      candidateProfileId: "profile-1",
      userId: "user-1",
      name: "Ada Park",
      image: null,
      headline: null,
      location: null,
      yearsExperience: null,
      isSearchable: true,
    },
    languages: [],
    status: LeadStatus.Active,
    assessments: [],
    createdAt: new Date("2026-09-01T00:00:00Z"),
    updatedAt: new Date("2026-09-01T00:00:00Z"),
    ...overrides,
  };
}
