import { beforeEach, describe, expect, test, vi } from "vitest";
import { OrganizationMembershipRequiredError } from "@/lib/errors/organizations";
import { WorkspaceMcpWorkspaceNotSelectedError } from "@/lib/errors/workspace-mcp";
import { resolveOAuthConsentWorkspace } from "@/server/services/workspace-mcp/resolve-oauth-consent-workspace";

const { assertOrganizationMemberMock } = vi.hoisted(() => ({
  assertOrganizationMemberMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/organizations/assert-organization-member", () => ({
  assertOrganizationMember: assertOrganizationMemberMock,
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const USER_ID = "usr_1";
const ORGANIZATION_ID = "org_1";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveOAuthConsentWorkspace", () => {
  beforeEach(() => {
    assertOrganizationMemberMock.mockReset();
  });

  test("returns the picked workspace for a member", async () => {
    assertOrganizationMemberMock.mockResolvedValue({ id: "mem_1" });

    await expect(
      resolveOAuthConsentWorkspace({
        userId: USER_ID,
        activeOrganizationId: ORGANIZATION_ID,
      }),
    ).resolves.toBe(ORGANIZATION_ID);
    expect(assertOrganizationMemberMock).toHaveBeenCalledWith({
      organizationId: ORGANIZATION_ID,
      userId: USER_ID,
    });
  });

  test("refuses a workspace the user is not a member of", async () => {
    assertOrganizationMemberMock.mockRejectedValue(
      new OrganizationMembershipRequiredError(),
    );

    await expect(
      resolveOAuthConsentWorkspace({
        userId: USER_ID,
        activeOrganizationId: ORGANIZATION_ID,
      }),
    ).rejects.toBeInstanceOf(OrganizationMembershipRequiredError);
  });

  test.each([null, undefined, "", 42])(
    "refuses a session with no workspace picked (%s)",
    async (activeOrganizationId) => {
      await expect(
        resolveOAuthConsentWorkspace({ userId: USER_ID, activeOrganizationId }),
      ).rejects.toBeInstanceOf(WorkspaceMcpWorkspaceNotSelectedError);
      expect(assertOrganizationMemberMock).not.toHaveBeenCalled();
    },
  );
});
