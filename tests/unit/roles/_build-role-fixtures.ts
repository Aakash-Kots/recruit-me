import { ROLE_ASSESSMENT_DEFAULT_SETTINGS } from "@/lib/constants/assessments";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import type { RoleAssessmentSummary, RoleCandidate } from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One of a role's assessments with test defaults: an active, never-issued take-home. */
export function buildRoleAssessment(
  overrides: Partial<RoleAssessmentSummary> = {},
): RoleAssessmentSummary {
  return {
    id: "role-assessment-1",
    roleId: "role-1",
    title: "Rate limiter",
    status: RoleAssessmentStatus.Active,
    stackTags: [],
    templateRepositoryFullName: null,
    version: 1,
    firstIssuedAt: null,
    settings: ROLE_ASSESSMENT_DEFAULT_SETTINGS,
    exercises: null,
    exercisesLastTestedHash: null,
    successCriteria: [],
    codeTaskReference: null,
    publishBlocker: null,
    updatedAt: new Date("2026-09-01T00:00:00Z"),
    ...overrides,
  };
}

/** One of a role's candidates with test defaults: an active role candidate with no assessments. */
export function buildRoleCandidate(
  overrides: Partial<RoleCandidate> = {},
): RoleCandidate {
  return {
    roleCandidateId: "role-candidate-1",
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
    status: RoleCandidateStatus.Active,
    assessments: [],
    createdAt: new Date("2026-09-01T00:00:00Z"),
    updatedAt: new Date("2026-09-01T00:00:00Z"),
    ...overrides,
  };
}
