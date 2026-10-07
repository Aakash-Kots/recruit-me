import { beforeEach, describe, expect, test, vi } from "vitest";
import { CopilotThreadAccess } from "@/lib/enums/copilot";
import { OrganizationRole } from "@/lib/enums/organizations";
import { CopilotThreadNotFoundError } from "@/lib/errors/copilot";
import { OrganizationMembershipRequiredError } from "@/lib/errors/organizations";
import { copilotThread } from "@/server/db/schema";
import { resolveCopilotThreadAccess } from "@/server/services/copilot/helpers";
import {
  fakeCopilotDatabase,
  renderCondition,
} from "./_fake-copilot-database";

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

const ORGANIZATION_ID = "org_1";
const THREAD_ID = "thread_1";
const AUTHOR_ID = "usr_author";
const OTHER_ID = "usr_other";

const THREAD_ROWS = new Map<unknown, unknown[]>([
  [copilotThread, [{ createdByUserId: AUTHOR_ID }]],
]);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function resolveAs(userId: string, rows = THREAD_ROWS) {
  const fake = fakeCopilotDatabase(rows);
  return {
    fake,
    access: resolveCopilotThreadAccess({
      organizationId: ORGANIZATION_ID,
      userId,
      threadId: THREAD_ID,
      database: fake.database,
    }),
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveCopilotThreadAccess", () => {
  beforeEach(() => {
    assertOrganizationMemberMock
      .mockReset()
      .mockResolvedValue({ role: OrganizationRole.Member });
  });

  test("the author may write, whatever their role", async () => {
    await expect(resolveAs(AUTHOR_ID).access).resolves.toBe(
      CopilotThreadAccess.Author,
    );
  });

  test.each([OrganizationRole.Owner, OrganizationRole.Admin])(
    "an %s may read another member's thread",
    async (memberRole) => {
      assertOrganizationMemberMock.mockResolvedValue({ role: memberRole });

      await expect(resolveAs(OTHER_ID).access).resolves.toBe(
        CopilotThreadAccess.Reader,
      );
    },
  );

  // A plain member cannot tell another member's thread from one that never existed.
  test("a member reading another member's thread sees it as missing", async () => {
    await expect(resolveAs(OTHER_ID).access).rejects.toThrow(
      CopilotThreadNotFoundError,
    );
  });

  test("a thread outside the workspace is missing even to an owner", async () => {
    assertOrganizationMemberMock.mockResolvedValue({ role: OrganizationRole.Owner });
    const { fake, access } = resolveAs(OTHER_ID, new Map());

    await expect(access).rejects.toThrow(CopilotThreadNotFoundError);
    expect(renderCondition(fake.queries[0]?.where).params).toEqual([
      THREAD_ID,
      ORGANIZATION_ID,
    ]);
  });

  test("a deleted thread is missing even to its author", async () => {
    const { fake, access } = resolveAs(AUTHOR_ID, new Map());

    await expect(access).rejects.toThrow(CopilotThreadNotFoundError);
    expect(renderCondition(fake.queries[0]?.where).sql).toContain(
      '"copilot_thread"."deleted_at" is null',
    );
  });

  test("a non-member is refused before the thread is read", async () => {
    assertOrganizationMemberMock.mockRejectedValue(
      new OrganizationMembershipRequiredError(),
    );
    const { fake, access } = resolveAs(AUTHOR_ID);

    await expect(access).rejects.toThrow(OrganizationMembershipRequiredError);
    expect(fake.queries).toEqual([]);
  });
});
