import { beforeEach, describe, expect, test, vi } from "vitest";
import { ROLE_ASSESSMENT_DEFAULT_SETTINGS } from "@/lib/constants/assessments";
import { AssessmentFormat, RoleAssessmentStatus } from "@/lib/enums/assessments";
import { RoleAssessmentNotFoundError } from "@/lib/errors/roles";
import type { RoleAssessmentSettings } from "@/lib/schemas";
import type { DbOrTransaction } from "@/server/db/client";
import {
  createRecordingDatabase,
  RecordedOperation,
  toWhereParams,
  withRecordedTransaction,
  type RecordedQuery,
} from "../_recording-database";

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
/* Constants */
// /////////////////////////////////////////////

const ROLE_ASSESSMENT_ID = "ra_1";
const UPDATED_AT = new Date("2026-09-01T00:00:00Z");

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The update's `returning` echoes what it set, or nothing when the row is
// archived, missing or of another workspace.
function recordRoleAssessmentTable(isFound: boolean) {
  const recording = createRecordingDatabase((query: RecordedQuery) => {
    if (query.operation === RecordedOperation.Update) {
      return isFound
        ? [
            {
              id: ROLE_ASSESSMENT_ID,
              roleId: "role_1",
              title: "Rate limiter",
              status: RoleAssessmentStatus.Active,
              stackTags: [],
              templateRepositoryFullName: null,
              version: 2,
              firstIssuedAt: null,
              updatedAt: UPDATED_AT,
              ...query.set,
            },
          ]
        : [];
    }
    return [];
  });
  return {
    database: withRecordedTransaction(recording.database),
    queries: recording.queries,
  };
}

function update(database: DbOrTransaction, settings: RoleAssessmentSettings) {
  return updateRoleAssessment({
    organizationId: "org_1",
    actorUserId: "usr_manager",
    roleAssessmentId: ROLE_ASSESSMENT_ID,
    settings,
    database,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("updateRoleAssessment", () => {
  beforeEach(() => {
    assertOrganizationRoleMock.mockReset().mockResolvedValue(undefined);
  });

  test("stores normalised settings on the workspace's active row", async () => {
    const { database, queries } = recordRoleAssessmentTable(true);

    const updated = await update(database, {
      ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
      format: AssessmentFormat.Timed,
      expectedHours: 1,
      timeLimitMinutes: 150,
      startWindowHours: 48,
    });

    const [write] = queries();
    expect(write?.operation).toBe(RecordedOperation.Update);
    expect(write?.set).toMatchObject({ format: AssessmentFormat.Timed, expectedHours: 3 });
    expect(toWhereParams(write as RecordedQuery)).toEqual([ROLE_ASSESSMENT_ID, "org_1", RoleAssessmentStatus.Archived]);
    expect(updated).toEqual({
      id: ROLE_ASSESSMENT_ID,
      roleId: "role_1",
      title: "Rate limiter",
      status: RoleAssessmentStatus.Active,
      stackTags: [],
      templateRepositoryFullName: null,
      version: 2,
      firstIssuedAt: null,
      settings: {
        ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
        format: AssessmentFormat.Timed,
        expectedHours: 3,
        timeLimitMinutes: 150,
        startWindowHours: 48,
      },
      updatedAt: UPDATED_AT,
    });
  });

  test("drops the timed fields of a take-home", async () => {
    const { database, queries } = recordRoleAssessmentTable(true);

    await update(database, {
      ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
      timeLimitMinutes: 60,
      startWindowHours: 12,
    });

    expect(queries()[0]?.set).toMatchObject({ timeLimitMinutes: null, startWindowHours: null });
  });

  test("refuses an archived or unknown role assessment", async () => {
    const { database, queries } = recordRoleAssessmentTable(false);

    await expect(update(database, ROLE_ASSESSMENT_DEFAULT_SETTINGS)).rejects.toBeInstanceOf(
      RoleAssessmentNotFoundError,
    );
    expect(queries()).toHaveLength(1);
  });
});
