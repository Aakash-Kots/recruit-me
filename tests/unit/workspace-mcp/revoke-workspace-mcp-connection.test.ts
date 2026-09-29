import { beforeEach, describe, expect, test, vi } from "vitest";
import { OrganizationRole } from "@/lib/enums/organizations";
import { OrganizationRoleRequiredError } from "@/lib/errors/organizations";
import { WorkspaceMcpConnectionNotFoundError } from "@/lib/errors/workspace-mcp";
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

const { revokeWorkspaceMcpConnection } = await import(
  "@/server/services/workspace-mcp/revoke-workspace-mcp-connection"
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ConsentRow = {
  clientId: string;
  userId: string | null;
};

type RevokeAsInput = {
  actorUserId: string;
  role: OrganizationRole;
  consentRows: ConsentRow[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ORGANIZATION_ID = "org_1";
const CONSENT_ID = "consent_1";
const MEMBER_CONSENT: ConsentRow = { clientId: "client_1", userId: "usr_member" };

const GRANT_TABLES = ["oauth_access_token", "oauth_refresh_token", "oauth_consent"];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The consent lookup answers with the staged rows, standing in for its id and
// workspace filter: an empty list is a consent from another workspace.
async function revokeAs({ actorUserId, role, consentRows }: RevokeAsInput) {
  assertOrganizationMemberMock.mockResolvedValue({ id: "mem_actor", role });
  const recording = createRecordingDatabase((query: RecordedQuery) =>
    query.operation === RecordedOperation.Select ? consentRows : [],
  );
  const outcome = revokeWorkspaceMcpConnection({
    organizationId: ORGANIZATION_ID,
    actorUserId,
    consentId: CONSENT_ID,
    database: withRecordedTransaction(recording.database),
  });
  return { outcome, queries: recording.queries };
}

function deletesOf(queries: RecordedQuery[]): RecordedQuery[] {
  return queries.filter((query) => query.operation === RecordedOperation.Delete);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("revokeWorkspaceMcpConnection", () => {
  beforeEach(() => {
    assertOrganizationMemberMock.mockReset();
  });

  test("lets a member revoke their own connection, deleting its tokens and consent", async () => {
    const { outcome, queries } = await revokeAs({
      actorUserId: "usr_member",
      role: OrganizationRole.Member,
      consentRows: [MEMBER_CONSENT],
    });
    await expect(outcome).resolves.toBeUndefined();

    const deletes = deletesOf(queries());
    expect(deletes.map((query) => query.table)).toEqual(GRANT_TABLES);
    for (const query of deletes) {
      expect(toWhereParams(query)).toEqual(
        expect.arrayContaining([ORGANIZATION_ID, "usr_member", "client_1"]),
      );
    }
  });

  test.each([OrganizationRole.Admin, OrganizationRole.Owner])(
    "lets a %s revoke another member's connection",
    async (role) => {
      const { outcome, queries } = await revokeAs({
        actorUserId: "usr_manager",
        role,
        consentRows: [MEMBER_CONSENT],
      });
      await expect(outcome).resolves.toBeUndefined();

      const deletes = deletesOf(queries());
      expect(deletes.map((query) => query.table)).toEqual(GRANT_TABLES);
      expect(toWhereParams(deletes[0]!)).toContain("usr_member");
      expect(toWhereParams(deletes[0]!)).not.toContain("usr_manager");
    },
  );

  test("refuses a member revoking someone else's connection, deleting nothing", async () => {
    const { outcome, queries } = await revokeAs({
      actorUserId: "usr_other",
      role: OrganizationRole.Member,
      consentRows: [MEMBER_CONSENT],
    });
    await expect(outcome).rejects.toBeInstanceOf(OrganizationRoleRequiredError);
    expect(deletesOf(queries())).toEqual([]);
  });

  test("treats a consent from another workspace as missing, deleting nothing", async () => {
    const { outcome, queries } = await revokeAs({
      actorUserId: "usr_manager",
      role: OrganizationRole.Owner,
      consentRows: [],
    });
    await expect(outcome).rejects.toBeInstanceOf(
      WorkspaceMcpConnectionNotFoundError,
    );

    const [lookup] = queries();
    expect(lookup?.table).toBe("oauth_consent");
    expect(toWhereParams(lookup!)).toEqual([CONSENT_ID, ORGANIZATION_ID]);
    expect(deletesOf(queries())).toEqual([]);
  });
});
