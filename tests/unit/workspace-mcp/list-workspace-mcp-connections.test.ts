import { beforeEach, describe, expect, test, vi } from "vitest";
import { OrganizationRole } from "@/lib/enums/organizations";
import {
  createRecordingDatabase,
  RecordedOperation,
  toWhereParams,
  type RecordedQuery,
} from "../_recording-database";

const { assertOrganizationMemberMock } = vi.hoisted(() => ({
  assertOrganizationMemberMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/organizations/assert-organization-member", () => ({
  assertOrganizationMember: assertOrganizationMemberMock,
}));

const { listWorkspaceMcpConnections } = await import(
  "@/server/services/workspace-mcp/list-workspace-mcp-connections"
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListAsInput = {
  actorUserId: string;
  role: OrganizationRole;
  consentRows: unknown[];
  toolCallRows: unknown[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ORGANIZATION_ID = "org_1";
const CONNECTED_AT = new Date("2026-09-20T10:00:00Z");
const LAST_USED_AT = new Date("2026-09-27T15:30:00Z");

const CONSENT_ROW = {
  consentId: "consent_1",
  clientId: "client_1",
  clientName: "Claude Code",
  clientDisabled: false,
  userId: "usr_member",
  memberName: "Ada",
  memberEmail: "ada@example.com",
  memberImage: null,
  connectedAt: CONNECTED_AT,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

async function listAs({ actorUserId, role, consentRows, toolCallRows }: ListAsInput) {
  assertOrganizationMemberMock.mockResolvedValue({ id: "mem_actor", role });
  const recording = createRecordingDatabase((query: RecordedQuery) => {
    if (query.operation !== RecordedOperation.Select) return [];
    return query.table === "oauth_consent" ? consentRows : toolCallRows;
  });
  const connections = await listWorkspaceMcpConnections({
    organizationId: ORGANIZATION_ID,
    actorUserId,
    database: recording.database,
  });
  const queryOn = (table: string) =>
    recording.queries().find((query) => query.table === table)!;
  return { connections, queryOn };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("listWorkspaceMcpConnections", () => {
  beforeEach(() => {
    assertOrganizationMemberMock.mockReset();
  });

  test("scopes both the consents and the access log to the workspace", async () => {
    const { queryOn } = await listAs({
      actorUserId: "usr_owner",
      role: OrganizationRole.Owner,
      consentRows: [],
      toolCallRows: [],
    });

    expect(toWhereParams(queryOn("oauth_consent"))[0]).toBe(ORGANIZATION_ID);
    expect(toWhereParams(queryOn("workspace_mcp_tool_call"))).toEqual([
      ORGANIZATION_ID,
    ]);
  });

  test("shows a manager everyone's connections", async () => {
    const { queryOn } = await listAs({
      actorUserId: "usr_owner",
      role: OrganizationRole.Admin,
      consentRows: [],
      toolCallRows: [],
    });

    expect(toWhereParams(queryOn("oauth_consent"))).not.toContain("usr_owner");
    expect(toWhereParams(queryOn("workspace_mcp_tool_call"))).not.toContain(
      "usr_owner",
    );
  });

  test("shows a member only their own connections", async () => {
    const { queryOn } = await listAs({
      actorUserId: "usr_member",
      role: OrganizationRole.Member,
      consentRows: [],
      toolCallRows: [],
    });

    expect(toWhereParams(queryOn("oauth_consent"))).toContain("usr_member");
    expect(toWhereParams(queryOn("workspace_mcp_tool_call"))).toEqual([
      ORGANIZATION_ID,
      "usr_member",
    ]);
  });

  test("attaches each connection's last tool call, or null before its first", async () => {
    const { connections } = await listAs({
      actorUserId: "usr_owner",
      role: OrganizationRole.Owner,
      consentRows: [
        CONSENT_ROW,
        { ...CONSENT_ROW, consentId: "consent_2", clientId: "client_2" },
      ],
      toolCallRows: [
        { userId: "usr_member", clientId: "client_1", lastUsedAt: LAST_USED_AT },
        { userId: "usr_other", clientId: "client_2", lastUsedAt: LAST_USED_AT },
      ],
    });

    expect(connections).toEqual([
      {
        consentId: "consent_1",
        clientId: "client_1",
        clientName: "Claude Code",
        userId: "usr_member",
        memberName: "Ada",
        memberEmail: "ada@example.com",
        memberImage: null,
        connectedAt: CONNECTED_AT,
        lastUsedAt: LAST_USED_AT,
      },
      expect.objectContaining({ consentId: "consent_2", lastUsedAt: null }),
    ]);
  });

  test("hides the name of a disabled client", async () => {
    const { connections } = await listAs({
      actorUserId: "usr_owner",
      role: OrganizationRole.Owner,
      consentRows: [{ ...CONSENT_ROW, clientDisabled: true }],
      toolCallRows: [],
    });

    expect(connections[0]?.clientName).toBeNull();
  });
});
