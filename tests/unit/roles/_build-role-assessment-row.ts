import {
  ROLE_ASSESSMENT_DEFAULT_SETTINGS,
  ROLE_ASSESSMENT_SIMULATION_DEFAULT_SETTINGS,
} from "@/lib/constants/assessments";
import { SIMULATION_SCENARIO_TEMPLATES } from "@/lib/constants/simulation-templates";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import type { VoiceCallExercise } from "@/lib/schemas";
import type { RoleAssessment } from "@/server/db/types";
import { toRoleAssessmentColumns } from "@/server/services/roles/helpers";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const [FIRST_TEMPLATE] = SIMULATION_SCENARIO_TEMPLATES;
if (!FIRST_TEMPLATE)
  throw new Error("No simulation scenario template to test with");

/** A complete voice call exercise: every scenario gap closed. */
export const COMPLETE_VOICE_CALL_EXERCISE: VoiceCallExercise =
  FIRST_TEMPLATE.exercise;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A stored role assessment row with test defaults: an active, never-issued code take-home. */
export function buildRoleAssessmentRow(
  overrides: Partial<RoleAssessment> = {},
): RoleAssessment {
  return {
    id: "ra_1",
    organizationId: "org_1",
    roleId: "role_1",
    title: "Rate limiter",
    body: "",
    status: RoleAssessmentStatus.Active,
    stackTags: [],
    templateRepositoryFullName: null,
    version: 1,
    firstIssuedAt: null,
    position: 0,
    ...toRoleAssessmentColumns(ROLE_ASSESSMENT_DEFAULT_SETTINGS),
    exercises: null,
    exercisesLastTestedHash: null,
    successCriteria: [],
    codeTaskReference: null,
    createdByUserId: "usr_manager",
    createdAt: new Date("2026-09-01T00:00:00Z"),
    updatedAt: new Date("2026-09-01T00:00:00Z"),
    ...overrides,
  };
}

/** A stored job simulation row with test defaults: a never-issued draft holding a complete scenario. */
export function buildSimulationRoleAssessmentRow(
  overrides: Partial<RoleAssessment> = {},
): RoleAssessment {
  return buildRoleAssessmentRow({
    title: "Double-charged subscription",
    status: RoleAssessmentStatus.Draft,
    ...toRoleAssessmentColumns(ROLE_ASSESSMENT_SIMULATION_DEFAULT_SETTINGS),
    exercises: [COMPLETE_VOICE_CALL_EXERCISE],
    ...overrides,
  });
}
