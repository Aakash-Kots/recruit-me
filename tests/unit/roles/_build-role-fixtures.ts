import { ROLE_ASSESSMENT_DEFAULT_SETTINGS } from "@/lib/constants/assessments";
import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import { LeadStatus } from "@/lib/enums/leads";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";
import type { RoleAssessmentSummary, RoleCandidate } from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One brief with test defaults: an active, never-issued first version. */
export function buildRoleBrief(
  overrides: Partial<AssessmentBriefSummary> = {},
): AssessmentBriefSummary {
  return {
    id: "brief-1",
    title: "Rate limiter",
    status: AssessmentBriefStatus.Active,
    stackTags: [],
    templateRepositoryFullName: null,
    version: 1,
    firstIssuedAt: null,
    updatedAt: new Date("2026-09-01T00:00:00Z"),
    ...overrides,
  };
}

/** One of a role's assessments with test defaults: an active take-home of the default brief. */
export function buildRoleAssessment(
  overrides: Partial<RoleAssessmentSummary> = {},
): RoleAssessmentSummary {
  return {
    id: "role-assessment-1",
    roleId: "role-1",
    brief: buildRoleBrief(),
    settings: ROLE_ASSESSMENT_DEFAULT_SETTINGS,
    archivedAt: null,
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
