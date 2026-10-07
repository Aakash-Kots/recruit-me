import { beforeEach, describe, expect, test, vi } from "vitest";
import { OrganizationRole } from "@/lib/enums/organizations";
import { CopilotThreadNotFoundError } from "@/lib/errors/copilot";
import { OrganizationMembershipRequiredError } from "@/lib/errors/organizations";
import { copilotThread } from "@/server/db/schema";
import { setCopilotThreadDeleted } from "@/server/services/copilot/set-copilot-thread-deleted";
import { fakeCopilotDatabase, renderCondition } from "./_fake-copilot-database";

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

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("setCopilotThreadDeleted", () => {
  beforeEach(() => {
    assertOrganizationMemberMock
      .mockReset()
      .mockResolvedValue({ role: OrganizationRole.Member });
  });

  test("deleting stamps deletedAt on the author's live thread", async () => {
    const fake = fakeCopilotDatabase({
      rowsByTable: new Map(),
      updateResults: [[{ id: THREAD_ID }]],
    });

    await setCopilotThreadDeleted({
      organizationId: ORGANIZATION_ID,
      userId: AUTHOR_ID,
      threadId: THREAD_ID,
      isDeleted: true,
      database: fake.database,
    });

    expect(fake.updates[0]?.table).toBe(copilotThread);
    expect(fake.updates[0]?.set.deletedAt).toBeInstanceOf(Date);
    const { sql, params } = renderCondition(fake.updates[0]?.where);
    expect(params).toEqual([THREAD_ID, ORGANIZATION_ID, AUTHOR_ID]);
    expect(sql).toContain('"copilot_thread"."deleted_at" is null');
  });

  test("restoring clears deletedAt on the author's deleted thread", async () => {
    const fake = fakeCopilotDatabase({
      rowsByTable: new Map(),
      updateResults: [[{ id: THREAD_ID }]],
    });

    await setCopilotThreadDeleted({
      organizationId: ORGANIZATION_ID,
      userId: AUTHOR_ID,
      threadId: THREAD_ID,
      isDeleted: false,
      database: fake.database,
    });

    expect(fake.updates[0]?.set).toEqual({ deletedAt: null });
    expect(renderCondition(fake.updates[0]?.where).sql).toContain(
      '"copilot_thread"."deleted_at" is not null',
    );
  });

  // Another member's thread, one already deleted, and a missing one all match no row.
  test("a thread the update does not match reads as missing", async () => {
    const fake = fakeCopilotDatabase({
      rowsByTable: new Map(),
      updateResults: [[]],
    });

    await expect(
      setCopilotThreadDeleted({
        organizationId: ORGANIZATION_ID,
        userId: "usr_other",
        threadId: THREAD_ID,
        isDeleted: true,
        database: fake.database,
      }),
    ).rejects.toThrow(CopilotThreadNotFoundError);
  });

  test("a non-member is refused before anything is written", async () => {
    assertOrganizationMemberMock.mockRejectedValue(
      new OrganizationMembershipRequiredError(),
    );
    const fake = fakeCopilotDatabase(new Map());

    await expect(
      setCopilotThreadDeleted({
        organizationId: ORGANIZATION_ID,
        userId: AUTHOR_ID,
        threadId: THREAD_ID,
        isDeleted: true,
        database: fake.database,
      }),
    ).rejects.toThrow(OrganizationMembershipRequiredError);
    expect(fake.updates).toEqual([]);
  });
});
