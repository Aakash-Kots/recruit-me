import { beforeEach, describe, expect, test, vi } from "vitest";
import { OrganizationRole } from "@/lib/enums/organizations";
import {
  OrganizationLastOwnerError,
  OrganizationRoleRequiredError,
} from "@/lib/errors/organizations";
import {
  createRecordingDatabase,
  RecordedOperation,
  toWhereParams,
  withRecordedTransaction,
  type RecordedQuery,
} from "../_recording-database";

const { assertOrganizationMemberMock } = vi.hoisted(() => ({
  assertOrganizationMemberMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/organizations/assert-organization-member", () => ({
  assertOrganizationMember: assertOrganizationMemberMock,
}));

const { removeMember } = await import(
  "@/server/services/organizations/remove-member"
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TargetRow = {
  id: string;
  userId: string;
  role: OrganizationRole;
};

type RemoveAsInput = {
  actorUserId: string;
  actorRole: OrganizationRole;
  target: TargetRow;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ORGANIZATION_ID = "org_1";
const MEMBER_TARGET: TargetRow = {
  id: "mem_target",
  userId: "usr_target",
  role: OrganizationRole.Member,
};

const GRANT_TABLES = ["oauth_access_token", "oauth_refresh_token", "oauth_consent"];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The first member select finds the target; the owner check finds no other owner.
function removeAs({ actorUserId, actorRole, target }: RemoveAsInput) {
  assertOrganizationMemberMock.mockResolvedValue({ id: "mem_actor", role: actorRole });
  let memberSelects = 0;
  const recording = createRecordingDatabase((query: RecordedQuery) => {
    if (query.operation !== RecordedOperation.Select) return [];
    memberSelects += 1;
    return memberSelects === 1 ? [target] : [];
  });
  const outcome = removeMember({
    organizationId: ORGANIZATION_ID,
    actorUserId,
    memberId: target.id,
    database: withRecordedTransaction(recording.database),
  });
  return { outcome, queries: recording.queries };
}

function grantDeletesOf(queries: RecordedQuery[]): RecordedQuery[] {
  return queries.filter(
    (query) =>
      query.operation === RecordedOperation.Delete &&
      query.table !== null &&
      GRANT_TABLES.includes(query.table),
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("removeMember", () => {
  beforeEach(() => {
    assertOrganizationMemberMock.mockReset();
  });

  test("purges every MCP grant the removed member holds in the workspace", async () => {
    const { outcome, queries } = removeAs({
      actorUserId: "usr_admin",
      actorRole: OrganizationRole.Admin,
      target: MEMBER_TARGET,
    });
    await expect(outcome).resolves.toBeUndefined();

    const deletes = grantDeletesOf(queries());
    expect(deletes.map((query) => query.table)).toEqual(GRANT_TABLES);
    for (const query of deletes) {
      expect(toWhereParams(query)).toEqual([ORGANIZATION_ID, "usr_target"]);
    }
  });

  test("purges the grants of a member who leaves", async () => {
    const { outcome, queries } = removeAs({
      actorUserId: "usr_target",
      actorRole: OrganizationRole.Member,
      target: MEMBER_TARGET,
    });
    await expect(outcome).resolves.toBeUndefined();
    expect(grantDeletesOf(queries())).toHaveLength(GRANT_TABLES.length);
  });

  test("leaves grants alone when a member may not remove someone else", async () => {
    const { outcome, queries } = removeAs({
      actorUserId: "usr_other",
      actorRole: OrganizationRole.Member,
      target: MEMBER_TARGET,
    });
    await expect(outcome).rejects.toBeInstanceOf(OrganizationRoleRequiredError);
    expect(grantDeletesOf(queries())).toEqual([]);
  });

  test("leaves grants alone when removing the last owner is refused", async () => {
    const { outcome, queries } = removeAs({
      actorUserId: "usr_target",
      actorRole: OrganizationRole.Owner,
      target: { ...MEMBER_TARGET, role: OrganizationRole.Owner },
    });
    await expect(outcome).rejects.toBeInstanceOf(OrganizationLastOwnerError);
    expect(grantDeletesOf(queries())).toEqual([]);
  });
});
