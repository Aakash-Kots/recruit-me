import { beforeEach, describe, expect, test, vi } from "vitest";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { RoleNotFoundError } from "@/lib/errors/roles";
import type { PositionedRoleAssessment } from "@/lib/types/roles";
import type { DbOrTransaction } from "@/server/db/client";
import {
  createRecordingDatabase,
  RecordedOperation,
  toWhereParams,
  withRecordedTransaction,
  type RecordedQuery,
} from "../_recording-database";
import { buildRoleAssessment } from "./_build-role-fixtures";

const { assertOrganizationRoleMock, readRoleAssessmentsMock } = vi.hoisted(() => ({
  assertOrganizationRoleMock: vi.fn(),
  readRoleAssessmentsMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/organizations/assert-organization-role", () => ({
  assertOrganizationRole: assertOrganizationRoleMock,
}));
vi.mock("@/server/services/roles/helpers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/services/roles/helpers")>()),
  readRoleAssessments: readRoleAssessmentsMock,
}));

const { setRoleAssessmentOrder } = await import(
  "@/server/services/roles/set-role-assessment-order"
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentTableState = {
  /** Rows the role lock finds: empty for a role of another workspace. */
  roleRows: unknown[];
  /** The role's active rows before the save. */
  current: PositionedRoleAssessment[];
  /** Row ids with at least one attempt. */
  attemptedIds: string[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ROLE_ID = "role_1";

const CURRENT: PositionedRoleAssessment[] = [
  { id: "ra_a", position: 0 },
  { id: "ra_b", position: 1 },
  { id: "ra_c", position: 2 },
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Only the first role_assessment select reads the current order.
function recordRoleAssessmentTable({ roleRows, current, attemptedIds }: RoleAssessmentTableState) {
  let roleAssessmentSelects = 0;
  const recording = createRecordingDatabase((query: RecordedQuery) => {
    if (query.operation !== RecordedOperation.Select) return [];
    if (query.table === "role") return roleRows;
    if (query.table === "assessment") {
      const [roleAssessmentId] = toWhereParams(query);
      return [{ total: attemptedIds.includes(String(roleAssessmentId)) ? 1 : 0 }];
    }
    roleAssessmentSelects += 1;
    return roleAssessmentSelects === 1 ? current : [];
  });
  return {
    database: withRecordedTransaction(recording.database),
    queries: recording.queries,
  };
}

function saveOrder(database: DbOrTransaction, roleAssessmentIds: string[]) {
  return setRoleAssessmentOrder({
    organizationId: "org_1",
    actorUserId: "usr_manager",
    roleId: ROLE_ID,
    roleAssessmentIds,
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

describe("setRoleAssessmentOrder", () => {
  beforeEach(() => {
    assertOrganizationRoleMock.mockReset().mockResolvedValue(undefined);
    readRoleAssessmentsMock.mockReset().mockResolvedValue([]);
  });

  test("moves only the rows whose position changed and returns the role's assessments", async () => {
    const saved = [buildRoleAssessment({ id: "ra_c" })];
    readRoleAssessmentsMock.mockResolvedValue(saved);
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [{ id: ROLE_ID }],
      current: CURRENT,
      attemptedIds: [],
    });

    await expect(saveOrder(database, ["ra_a", "ra_c", "ra_b"])).resolves.toBe(saved);

    expect(
      writesOf(queries()).map((query) => ({ set: query.set, where: toWhereParams(query) })),
    ).toEqual([
      { set: { position: 1 }, where: ["ra_c"] },
      { set: { position: 2 }, where: ["ra_b"] },
    ]);
    expect(readRoleAssessmentsMock).toHaveBeenCalledWith(
      expect.objectContaining({ roleIds: [ROLE_ID], includeArchived: false }),
    );
  });

  test("archives a left-out row with attempts and deletes one without", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [{ id: ROLE_ID }],
      current: CURRENT,
      attemptedIds: ["ra_a"],
    });

    await saveOrder(database, ["ra_b"]);

    expect(
      writesOf(queries()).map((query) => ({
        operation: query.operation,
        set: query.set,
        where: toWhereParams(query),
      })),
    ).toEqual([
      { operation: RecordedOperation.Update, set: { status: RoleAssessmentStatus.Archived }, where: ["ra_a"] },
      { operation: RecordedOperation.Delete, set: null, where: ["ra_c"] },
      { operation: RecordedOperation.Update, set: { position: 0 }, where: ["ra_b"] },
    ]);
  });

  test("refuses a role of another workspace", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [],
      current: CURRENT,
      attemptedIds: [],
    });

    await expect(saveOrder(database, [])).rejects.toBeInstanceOf(RoleNotFoundError);
    expect(writesOf(queries())).toEqual([]);
    expect(readRoleAssessmentsMock).not.toHaveBeenCalled();
  });
});
