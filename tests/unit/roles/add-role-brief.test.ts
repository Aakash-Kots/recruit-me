import { beforeEach, describe, expect, test, vi } from "vitest";
import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import {
  BriefNotActiveError,
  BriefNotFoundError,
} from "@/lib/errors/assessments";
import { BriefAlreadyOnRoleError, RoleNotFoundError } from "@/lib/errors/roles";
import type { DbOrTransaction } from "@/server/db/client";
import {
  createRecordingDatabase,
  RecordedOperation,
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

const { addRoleBrief } = await import("@/server/services/roles/add-role-brief");

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleBriefTableState = {
  /** Rows the role lock finds: empty for a role of another workspace. */
  roleRows: unknown[];
  /** Whether the brief is already on the role. */
  isOnRole: boolean;
  /** The highest position on the role, or null when it has no briefs. */
  lastPosition: number | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ROLE_ID = "role_1";
const BRIEF_ID = "brief_1";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The role lock reads `role`; the first role_brief select is the duplicate
// check and the second is the max position.
function recordRoleBriefTable({ roleRows, isOnRole, lastPosition }: RoleBriefTableState) {
  let roleBriefSelects = 0;
  const recording = createRecordingDatabase((query: RecordedQuery) => {
    if (query.operation !== RecordedOperation.Select) return [];
    if (query.table === "role") return roleRows;
    roleBriefSelects += 1;
    if (roleBriefSelects === 1) return isOnRole ? [{ id: "rb_existing" }] : [];
    return [{ position: lastPosition }];
  });
  const database = {
    ...recording.database,
    transaction: async (run: (transaction: DbOrTransaction) => Promise<unknown>) =>
      run(recording.database),
  } as unknown as DbOrTransaction;
  return { database, queries: recording.queries };
}

function addTo(database: DbOrTransaction) {
  return addRoleBrief({
    organizationId: "org_1",
    actorUserId: "usr_manager",
    roleId: ROLE_ID,
    briefId: BRIEF_ID,
    database,
  });
}

function insertsOf(queries: RecordedQuery[]): RecordedQuery[] {
  return queries.filter((query) => query.operation === RecordedOperation.Insert);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("addRoleBrief", () => {
  beforeEach(() => {
    assertOrganizationRoleMock.mockReset().mockResolvedValue(undefined);
    findBriefForOrganizationMock
      .mockReset()
      .mockResolvedValue({ id: BRIEF_ID, status: AssessmentBriefStatus.Draft });
  });

  test("appends a draft after the role's last brief", async () => {
    const { database, queries } = recordRoleBriefTable({
      roleRows: [{ id: ROLE_ID }],
      isOnRole: false,
      lastPosition: 2,
    });

    await expect(addTo(database)).resolves.toMatchObject({ id: BRIEF_ID });

    const [insert] = insertsOf(queries());
    expect(insert?.table).toBe("role_brief");
    expect(insert?.values).toEqual([
      {
        organizationId: "org_1",
        roleId: ROLE_ID,
        briefId: BRIEF_ID,
        position: 3,
        createdByUserId: "usr_manager",
      },
    ]);
  });

  test("puts the first brief of a role at position 0", async () => {
    const { database, queries } = recordRoleBriefTable({
      roleRows: [{ id: ROLE_ID }],
      isOnRole: false,
      lastPosition: null,
    });

    await addTo(database);

    expect(insertsOf(queries())[0]?.values[0]).toMatchObject({ position: 0 });
  });

  test("refuses a brief already on the role", async () => {
    const { database, queries } = recordRoleBriefTable({
      roleRows: [{ id: ROLE_ID }],
      isOnRole: true,
      lastPosition: 0,
    });

    await expect(addTo(database)).rejects.toBeInstanceOf(BriefAlreadyOnRoleError);
    expect(insertsOf(queries())).toEqual([]);
  });

  test("refuses an archived brief before touching the role", async () => {
    findBriefForOrganizationMock.mockResolvedValue({
      id: BRIEF_ID,
      status: AssessmentBriefStatus.Archived,
    });
    const { database, queries } = recordRoleBriefTable({
      roleRows: [{ id: ROLE_ID }],
      isOnRole: false,
      lastPosition: null,
    });

    await expect(addTo(database)).rejects.toBeInstanceOf(BriefNotActiveError);
    expect(queries()).toEqual([]);
  });

  test("refuses a brief of another workspace", async () => {
    findBriefForOrganizationMock.mockResolvedValue(null);
    const { database } = recordRoleBriefTable({
      roleRows: [{ id: ROLE_ID }],
      isOnRole: false,
      lastPosition: null,
    });

    await expect(addTo(database)).rejects.toBeInstanceOf(BriefNotFoundError);
  });

  test("refuses a role of another workspace", async () => {
    const { database, queries } = recordRoleBriefTable({
      roleRows: [],
      isOnRole: false,
      lastPosition: null,
    });

    await expect(addTo(database)).rejects.toBeInstanceOf(RoleNotFoundError);
    expect(insertsOf(queries())).toEqual([]);
  });
});
