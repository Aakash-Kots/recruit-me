import { beforeEach, describe, expect, test, vi } from "vitest";
import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import { BriefNotActiveError } from "@/lib/errors/assessments";
import type { DbOrTransaction } from "@/server/db/client";
import {
  createRecordingDatabase,
  RecordedOperation,
  type RecordedQuery,
} from "../_recording-database";

const { assertOrganizationRoleMock, readRoleBriefsMock } = vi.hoisted(() => ({
  assertOrganizationRoleMock: vi.fn(),
  readRoleBriefsMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/organizations/assert-organization-role", () => ({
  assertOrganizationRole: assertOrganizationRoleMock,
}));
vi.mock("@/server/services/roles/helpers", () => ({
  readRoleBriefs: readRoleBriefsMock,
}));

const { setRoleBriefs } = await import("@/server/services/roles/set-role-briefs");

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ROLE_ID = "role_1";
const BRIEF_ID = "brief_1";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// An empty role whose one candidate brief has the given status.
function recordEmptyRole(status: AssessmentBriefStatus) {
  const recording = createRecordingDatabase((query: RecordedQuery) => {
    if (query.operation !== RecordedOperation.Select) return [];
    if (query.table === "role") return [{ id: ROLE_ID }];
    if (query.table === "assessment_brief") return [{ id: BRIEF_ID, status }];
    return [];
  });
  const database = {
    ...recording.database,
    transaction: async (run: (transaction: DbOrTransaction) => Promise<unknown>) =>
      run(recording.database),
  } as unknown as DbOrTransaction;
  return { database, queries: recording.queries };
}

function saveOneBrief(database: DbOrTransaction) {
  return setRoleBriefs({
    organizationId: "org_1",
    actorUserId: "usr_manager",
    roleId: ROLE_ID,
    briefIds: [BRIEF_ID],
    database,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("setRoleBriefs", () => {
  beforeEach(() => {
    assertOrganizationRoleMock.mockReset().mockResolvedValue(undefined);
    readRoleBriefsMock.mockReset().mockResolvedValue([]);
  });

  test("adds a draft brief to a role", async () => {
    const { database, queries } = recordEmptyRole(AssessmentBriefStatus.Draft);

    await saveOneBrief(database);

    const insert = queries().find((query) => query.operation === RecordedOperation.Insert);
    expect(insert?.values).toEqual([
      expect.objectContaining({ briefId: BRIEF_ID, position: 0 }),
    ]);
  });

  test("refuses to add an archived brief", async () => {
    const { database, queries } = recordEmptyRole(AssessmentBriefStatus.Archived);

    await expect(saveOneBrief(database)).rejects.toBeInstanceOf(BriefNotActiveError);
    expect(queries().some((query) => query.operation === RecordedOperation.Insert)).toBe(false);
  });
});
