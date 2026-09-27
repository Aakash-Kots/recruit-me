import { beforeEach, describe, expect, test, vi } from "vitest";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { RoleAssessmentNotFoundError, RoleNotFoundError } from "@/lib/errors/roles";
import type { DbOrTransaction } from "@/server/db/client";
import type { PositionedRoleAssessment } from "@/lib/types/roles";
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

const { removeRoleAssessment } = await import(
  "@/server/services/roles/remove-role-assessment"
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentTableState = {
  /** Rows the role lock finds: empty for a role of another workspace. */
  roleRows: unknown[];
  /** The row's status, or null when the workspace has no such row. */
  rowStatus: RoleAssessmentStatus | null;
  /** Attempts issued from that row. */
  attemptCount: number;
  /** The role's active rows once it is taken off, in position order. */
  remaining: PositionedRoleAssessment[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ROLE_ID = "role_1";
const ROW_ID = "ra_removed";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The first two role_assessment selects find the row before and under the role
// lock; the third reads what is left for renumbering. The `assessment` select counts attempts.
function recordRoleAssessmentTable({
  roleRows,
  rowStatus,
  attemptCount,
  remaining,
}: RoleAssessmentTableState) {
  let roleAssessmentSelects = 0;
  const recording = createRecordingDatabase((query: RecordedQuery) => {
    if (query.operation !== RecordedOperation.Select) return [];
    if (query.table === "role") return roleRows;
    if (query.table === "assessment") return [{ total: attemptCount }];
    roleAssessmentSelects += 1;
    if (roleAssessmentSelects <= 2) {
      return rowStatus === null ? [] : [{ id: ROW_ID, roleId: ROLE_ID, status: rowStatus }];
    }
    return remaining;
  });
  return {
    database: withRecordedTransaction(recording.database),
    queries: recording.queries,
  };
}

function removeFrom(database: DbOrTransaction) {
  return removeRoleAssessment({
    organizationId: "org_1",
    actorUserId: "usr_manager",
    roleAssessmentId: ROW_ID,
    database,
  });
}

function writesOf(queries: RecordedQuery[]): RecordedQuery[] {
  return queries.filter(
    (query) =>
      query.operation === RecordedOperation.Update ||
      query.operation === RecordedOperation.Delete,
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("removeRoleAssessment", () => {
  beforeEach(() => {
    assertOrganizationRoleMock.mockReset().mockResolvedValue(undefined);
  });

  test("archives a role assessment that has attempts", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [{ id: ROLE_ID }],
      rowStatus: RoleAssessmentStatus.Active,
      attemptCount: 2,
      remaining: [],
    });

    await expect(removeFrom(database)).resolves.toEqual({ isArchived: true });

    const writes = writesOf(queries());
    expect(writes).toHaveLength(1);
    expect(writes[0]?.operation).toBe(RecordedOperation.Update);
    expect(writes[0]?.set).toEqual({ status: RoleAssessmentStatus.Archived });
    expect(toWhereParams(writes[0] as RecordedQuery)).toEqual([ROW_ID]);
  });

  test("deletes a role assessment with no attempts", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [{ id: ROLE_ID }],
      rowStatus: RoleAssessmentStatus.Active,
      attemptCount: 0,
      remaining: [],
    });

    await expect(removeFrom(database)).resolves.toEqual({ isArchived: false });

    const writes = writesOf(queries());
    expect(writes).toHaveLength(1);
    expect(writes[0]?.operation).toBe(RecordedOperation.Delete);
    expect(writes[0]?.table).toBe("role_assessment");
    expect(toWhereParams(writes[0] as RecordedQuery)).toEqual([ROW_ID]);
  });

  test("closes the gap the removal leaves in the order", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [{ id: ROLE_ID }],
      rowStatus: RoleAssessmentStatus.Active,
      attemptCount: 0,
      remaining: [
        { id: "ra_b", position: 1 },
        { id: "ra_c", position: 2 },
      ],
    });

    await removeFrom(database);

    const renumbers = queries().filter(
      (query) => query.operation === RecordedOperation.Update,
    );
    expect(
      renumbers.map((query) => ({ set: query.set, where: toWhereParams(query) })),
    ).toEqual([
      { set: { position: 0 }, where: ["ra_b"] },
      { set: { position: 1 }, where: ["ra_c"] },
    ]);
  });

  test("refuses an assessment of another workspace", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [{ id: ROLE_ID }],
      rowStatus: null,
      attemptCount: 0,
      remaining: [],
    });

    await expect(removeFrom(database)).rejects.toBeInstanceOf(RoleAssessmentNotFoundError);
    expect(writesOf(queries())).toEqual([]);
  });

  test("refuses an assessment already archived", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [{ id: ROLE_ID }],
      rowStatus: RoleAssessmentStatus.Archived,
      attemptCount: 1,
      remaining: [],
    });

    await expect(removeFrom(database)).rejects.toBeInstanceOf(RoleAssessmentNotFoundError);
    expect(writesOf(queries())).toEqual([]);
  });

  test("refuses a role of another workspace", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [],
      rowStatus: RoleAssessmentStatus.Active,
      attemptCount: 0,
      remaining: [],
    });

    await expect(removeFrom(database)).rejects.toBeInstanceOf(RoleNotFoundError);
    expect(writesOf(queries())).toEqual([]);
  });
});
