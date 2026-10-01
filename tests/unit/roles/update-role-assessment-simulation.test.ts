import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  ASSESSMENT_DEFAULT_ENVIRONMENT,
  ROLE_ASSESSMENT_DEFAULT_SETTINGS,
  ROLE_ASSESSMENT_SIMULATION_DEFAULT_SETTINGS,
} from "@/lib/constants/assessments";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { AssessmentKind } from "@/lib/enums/assessments";
import { AssessmentKindMismatchError } from "@/lib/errors/assessments";
import type { RoleAssessmentSettings } from "@/lib/schemas";
import type { DbOrTransaction } from "@/server/db/client";
import type { RoleAssessment } from "@/server/db/types";
import {
  createRecordingDatabase,
  RecordedOperation,
  withRecordedTransaction,
  type RecordedQuery,
} from "../_recording-database";
import {
  buildRoleAssessmentRow,
  buildSimulationRoleAssessmentRow,
} from "./_build-role-assessment-row";

const { assertOrganizationRoleMock } = vi.hoisted(() => ({
  assertOrganizationRoleMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/organizations/assert-organization-role", () => ({
  assertOrganizationRole: assertOrganizationRoleMock,
}));

const { updateRoleAssessment } = await import(
  "@/server/services/roles/update-role-assessment"
);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The role lock reads `role`; both role_assessment selects (before and under the
// lock) find the stored row, and the update echoes what it set onto it.
function recordRoleAssessmentTable(row: RoleAssessment) {
  const recording = createRecordingDatabase((query: RecordedQuery) => {
    if (query.operation === RecordedOperation.Update)
      return [{ ...row, ...query.set }];
    if (query.operation !== RecordedOperation.Select) return [];
    if (query.table === "role") return [{ id: row.roleId }];
    return [row];
  });
  return {
    database: withRecordedTransaction(recording.database),
    queries: recording.queries,
  };
}

function update(
  database: DbOrTransaction,
  row: RoleAssessment,
  settings: RoleAssessmentSettings,
) {
  return updateRoleAssessment({
    organizationId: row.organizationId,
    actorUserId: "usr_manager",
    roleAssessmentId: row.id,
    settings,
    database,
  });
}

function writeOf(queries: RecordedQuery[]): RecordedQuery | undefined {
  return queries.find((query) => query.operation === RecordedOperation.Update);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("updateRoleAssessment for a job simulation", () => {
  beforeEach(() => {
    assertOrganizationRoleMock.mockReset().mockResolvedValue(undefined);
  });

  test("refuses turning a coding task into a simulation, writing nothing", async () => {
    const row = buildRoleAssessmentRow();
    const { database, queries } = recordRoleAssessmentTable(row);

    await expect(
      update(database, row, ROLE_ASSESSMENT_SIMULATION_DEFAULT_SETTINGS),
    ).rejects.toBeInstanceOf(AssessmentKindMismatchError);
    expect(writeOf(queries())).toBeUndefined();
  });

  test("refuses turning a simulation into a coding task, writing nothing", async () => {
    const row = buildSimulationRoleAssessmentRow();
    const { database, queries } = recordRoleAssessmentTable(row);

    await expect(
      update(database, row, ROLE_ASSESSMENT_DEFAULT_SETTINGS),
    ).rejects.toBeInstanceOf(AssessmentKindMismatchError);
    expect(writeOf(queries())).toBeUndefined();
  });

  test("stores a simulation's settings with no environment and only its kind's evals", async () => {
    const row = buildSimulationRoleAssessmentRow();
    const { database, queries } = recordRoleAssessmentTable(row);

    const updated = await update(database, row, {
      ...ROLE_ASSESSMENT_SIMULATION_DEFAULT_SETTINGS,
      environment: ASSESSMENT_DEFAULT_ENVIRONMENT,
      enabledEvals: Object.values(AssessmentEval),
      timeLimitMinutes: 30,
    });

    expect(writeOf(queries())?.set).toMatchObject({
      kind: AssessmentKind.Simulation,
      environment: null,
      enabledEvals: [],
      timeLimitMinutes: 30,
      expectedHours: 1,
    });
    expect(updated.settings).toMatchObject({
      kind: AssessmentKind.Simulation,
      environment: null,
      timeLimitMinutes: 30,
    });
  });
});
