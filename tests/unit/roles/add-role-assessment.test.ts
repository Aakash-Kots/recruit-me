import { beforeEach, describe, expect, test, vi } from "vitest";
import { ROLE_ASSESSMENT_DEFAULT_SETTINGS } from "@/lib/constants/assessments";
import { AssessmentBriefStatus, AssessmentFormat } from "@/lib/enums/assessments";
import {
  BriefNotActiveError,
  BriefNotFoundError,
} from "@/lib/errors/assessments";
import { BriefAlreadyOnRoleError, RoleNotFoundError } from "@/lib/errors/roles";
import type { RoleAssessmentSettings } from "@/lib/schemas";
import type { DbOrTransaction } from "@/server/db/client";
import {
  createRecordingDatabase,
  RecordedOperation,
  toWhereParams,
  withRecordedTransaction,
  type RecordedQuery,
} from "../_recording-database";

const { assertOrganizationRoleMock, findBriefForOrganizationMock } = vi.hoisted(() => ({
  assertOrganizationRoleMock: vi.fn(),
  findBriefForOrganizationMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/organizations/assert-organization-role", () => ({
  assertOrganizationRole: assertOrganizationRoleMock,
}));
vi.mock("@/server/services/assessment-briefs/helpers", () => ({
  findBriefForOrganization: findBriefForOrganizationMock,
  toAssessmentBriefSummary: (row: unknown) => row,
}));

const { addRoleAssessment } = await import("@/server/services/roles/add-role-assessment");

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ExistingRoleAssessment = {
  id: string;
  archivedAt: Date | null;
};

type RoleAssessmentTableState = {
  /** Rows the role lock finds: empty for a role of another workspace. */
  roleRows: unknown[];
  /** The role's existing row for the brief, archived or not, or null for none. */
  existing: ExistingRoleAssessment | null;
  /** The highest active position on the role, or null when it has none. */
  lastPosition: number | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ROLE_ID = "role_1";
const BRIEF_ID = "brief_1";
const ARCHIVED_ROW_ID = "ra_archived";
const NEW_ROW_ID = "ra_new";

const TIMED_SETTINGS: RoleAssessmentSettings = {
  ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
  format: AssessmentFormat.Timed,
  expectedHours: 1,
  timeLimitMinutes: 90,
  startWindowHours: 24,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The role lock reads `role`; the first role_assessment select looks for the
// (role, brief) row and the second reads the max active position.
function recordRoleAssessmentTable({
  roleRows,
  existing,
  lastPosition,
}: RoleAssessmentTableState) {
  let roleAssessmentSelects = 0;
  const recording = createRecordingDatabase((query: RecordedQuery) => {
    if (query.operation === RecordedOperation.Insert) {
      return query.values.map((value) => ({ id: NEW_ROW_ID, archivedAt: null, ...value }));
    }
    if (query.operation === RecordedOperation.Update) {
      return [{ id: ARCHIVED_ROW_ID, roleId: ROLE_ID, ...query.set }];
    }
    if (query.operation !== RecordedOperation.Select) return [];
    if (query.table === "role") return roleRows;
    roleAssessmentSelects += 1;
    if (roleAssessmentSelects === 1) return existing ? [existing] : [];
    return [{ position: lastPosition }];
  });
  return {
    database: withRecordedTransaction(recording.database),
    queries: recording.queries,
  };
}

function addTo(database: DbOrTransaction, settings = ROLE_ASSESSMENT_DEFAULT_SETTINGS) {
  return addRoleAssessment({
    organizationId: "org_1",
    actorUserId: "usr_manager",
    roleId: ROLE_ID,
    briefId: BRIEF_ID,
    settings,
    database,
  });
}

function writesOf(queries: RecordedQuery[]): RecordedQuery[] {
  return queries.filter(
    (query) =>
      query.operation === RecordedOperation.Insert ||
      query.operation === RecordedOperation.Update,
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("addRoleAssessment", () => {
  beforeEach(() => {
    assertOrganizationRoleMock.mockReset().mockResolvedValue(undefined);
    findBriefForOrganizationMock
      .mockReset()
      .mockResolvedValue({ id: BRIEF_ID, status: AssessmentBriefStatus.Draft });
  });

  test("appends a draft after the role's last assessment with its settings", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [{ id: ROLE_ID }],
      existing: null,
      lastPosition: 2,
    });

    await expect(addTo(database)).resolves.toMatchObject({
      id: NEW_ROW_ID,
      roleId: ROLE_ID,
      settings: ROLE_ASSESSMENT_DEFAULT_SETTINGS,
      archivedAt: null,
    });

    const [insert] = writesOf(queries());
    expect(insert?.operation).toBe(RecordedOperation.Insert);
    expect(insert?.table).toBe("role_assessment");
    expect(insert?.values).toEqual([
      {
        ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
        organizationId: "org_1",
        roleId: ROLE_ID,
        briefId: BRIEF_ID,
        position: 3,
        createdByUserId: "usr_manager",
      },
    ]);
  });

  test("puts the first assessment of a role at position 0", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [{ id: ROLE_ID }],
      existing: null,
      lastPosition: null,
    });

    await addTo(database);

    expect(writesOf(queries())[0]?.values[0]).toMatchObject({ position: 0 });
  });

  test("stores timed settings with whole hours derived from the limit", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [{ id: ROLE_ID }],
      existing: null,
      lastPosition: null,
    });

    await addTo(database, TIMED_SETTINGS);

    expect(writesOf(queries())[0]?.values[0]).toMatchObject({
      format: AssessmentFormat.Timed,
      expectedHours: 2,
      timeLimitMinutes: 90,
      startWindowHours: 24,
    });
  });

  test("brings an archived row back at the end with the new settings", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [{ id: ROLE_ID }],
      existing: { id: ARCHIVED_ROW_ID, archivedAt: new Date("2026-09-01T00:00:00Z") },
      lastPosition: 1,
    });

    await expect(addTo(database, TIMED_SETTINGS)).resolves.toMatchObject({
      id: ARCHIVED_ROW_ID,
      archivedAt: null,
      settings: { format: AssessmentFormat.Timed, expectedHours: 2 },
    });

    const writes = writesOf(queries());
    expect(writes).toHaveLength(1);
    expect(writes[0]?.operation).toBe(RecordedOperation.Update);
    expect(writes[0]?.set).toMatchObject({ position: 2, archivedAt: null, timeLimitMinutes: 90 });
    expect(toWhereParams(writes[0] as RecordedQuery)).toEqual([ARCHIVED_ROW_ID]);
  });

  test("refuses a brief the role already gives out", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [{ id: ROLE_ID }],
      existing: { id: "ra_active", archivedAt: null },
      lastPosition: 0,
    });

    await expect(addTo(database)).rejects.toBeInstanceOf(BriefAlreadyOnRoleError);
    expect(writesOf(queries())).toEqual([]);
  });

  test("refuses an archived brief before touching the role", async () => {
    findBriefForOrganizationMock.mockResolvedValue({
      id: BRIEF_ID,
      status: AssessmentBriefStatus.Archived,
    });
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [{ id: ROLE_ID }],
      existing: null,
      lastPosition: null,
    });

    await expect(addTo(database)).rejects.toBeInstanceOf(BriefNotActiveError);
    expect(queries()).toEqual([]);
  });

  test("refuses a brief of another workspace", async () => {
    findBriefForOrganizationMock.mockResolvedValue(null);
    const { database } = recordRoleAssessmentTable({
      roleRows: [{ id: ROLE_ID }],
      existing: null,
      lastPosition: null,
    });

    await expect(addTo(database)).rejects.toBeInstanceOf(BriefNotFoundError);
  });

  test("refuses a role of another workspace", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      roleRows: [],
      existing: null,
      lastPosition: null,
    });

    await expect(addTo(database)).rejects.toBeInstanceOf(RoleNotFoundError);
    expect(writesOf(queries())).toEqual([]);
  });
});
