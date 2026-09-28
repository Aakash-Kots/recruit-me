import { beforeEach, describe, expect, test, vi } from "vitest";
import { OrganizationMembershipRequiredError } from "@/lib/errors/organizations";
import { WorkspaceMcpGrantRevokedError } from "@/lib/errors/workspace-mcp";
import type { DbOrTransaction } from "@/server/db/client";
import { resolveWorkspaceMcpGrant } from "@/server/services/workspace-mcp/resolve-workspace-mcp-grant";

const { assertOrganizationMemberMock } = vi.hoisted(() => ({
  assertOrganizationMemberMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/organizations/assert-organization-member", () => ({
  assertOrganizationMember: assertOrganizationMemberMock,
}));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ConsentRow = {
  organizationSlug: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const GRANT = { userId: "usr_1", organizationId: "org_1", clientId: "client_1" };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Answers the consent lookup with the staged rows, standing in for its filters: an
// empty list is a consent that was revoked or never covered this workspace.
function fakeDatabase(rows: ConsentRow[]): DbOrTransaction {
  const query = {
    from: () => query,
    innerJoin: () => query,
    where: () => query,
    limit: async () => rows,
  };
  return { select: () => query } as unknown as DbOrTransaction;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveWorkspaceMcpGrant", () => {
  beforeEach(() => {
    assertOrganizationMemberMock.mockReset().mockResolvedValue({ id: "mem_1" });
  });

  test("returns the actor with its workspace slug while membership and consent stand", async () => {
    await expect(
      resolveWorkspaceMcpGrant({
        ...GRANT,
        database: fakeDatabase([{ organizationSlug: "acme" }]),
      }),
    ).resolves.toEqual({ ...GRANT, organizationSlug: "acme" });
  });

  test("refuses once the member has left the workspace", async () => {
    assertOrganizationMemberMock.mockRejectedValue(
      new OrganizationMembershipRequiredError(),
    );

    await expect(
      resolveWorkspaceMcpGrant({
        ...GRANT,
        database: fakeDatabase([{ organizationSlug: "acme" }]),
      }),
    ).rejects.toBeInstanceOf(WorkspaceMcpGrantRevokedError);
  });

  test("refuses once the consent is gone", async () => {
    await expect(
      resolveWorkspaceMcpGrant({ ...GRANT, database: fakeDatabase([]) }),
    ).rejects.toBeInstanceOf(WorkspaceMcpGrantRevokedError);
  });

  test("lets an unexpected membership failure surface", async () => {
    assertOrganizationMemberMock.mockRejectedValue(new Error("db down"));

    await expect(
      resolveWorkspaceMcpGrant({
        ...GRANT,
        database: fakeDatabase([{ organizationSlug: "acme" }]),
      }),
    ).rejects.toThrow("db down");
  });
});
