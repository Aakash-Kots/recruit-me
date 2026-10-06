import { beforeEach, describe, expect, test, vi } from "vitest";
import { CopilotHistoryScope } from "@/lib/enums/copilot";
import { OrganizationRole } from "@/lib/enums/organizations";
import { OrganizationRoleRequiredError } from "@/lib/errors/organizations";
import { copilotThread } from "@/server/db/schema";
import { listCopilotThreads } from "@/server/services/copilot/list-copilot-threads";
import { fakeCopilotDatabase, renderCondition } from "./_fake-copilot-database";

const { assertOrganizationRoleMock } = vi.hoisted(() => ({
  assertOrganizationRoleMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/organizations/assert-organization-role", () => ({
  assertOrganizationRole: assertOrganizationRoleMock,
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ORGANIZATION_ID = "org_1";
const VIEWER_ID = "usr_viewer";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function threadRow(
  id: string,
  lastMessageAt: Date,
  deletedAt: Date | null = null,
) {
  return {
    id,
    title: `Thread ${id}`,
    lastMessageAt,
    deletedAt,
    createdAt: lastMessageAt,
    authorUserId: VIEWER_ID,
    authorName: "Sam Viewer",
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("listCopilotThreads", () => {
  beforeEach(() => {
    assertOrganizationRoleMock
      .mockReset()
      .mockResolvedValue({ role: OrganizationRole.Member });
  });

  test("Mine admits every role and scopes the query to the viewer's threads", async () => {
    const fake = fakeCopilotDatabase(new Map());

    await listCopilotThreads({
      organizationId: ORGANIZATION_ID,
      userId: VIEWER_ID,
      scope: CopilotHistoryScope.Mine,
      cursor: null,
      limit: 30,
      database: fake.database,
    });

    expect(assertOrganizationRoleMock).toHaveBeenCalledWith(
      expect.objectContaining({
        allowedRoles: Object.values(OrganizationRole),
      }),
    );
    expect(fake.queries[0]?.from).toBe(copilotThread);
    expect(fake.queries[0]?.limit).toBe(31);
    const { sql, params } = renderCondition(fake.queries[0]?.where);
    expect(params).toEqual([ORGANIZATION_ID, VIEWER_ID]);
    expect(sql).toContain('"copilot_thread"."deleted_at" is null');
  });

  test("All members needs a manager role and reads every author's threads", async () => {
    const fake = fakeCopilotDatabase(new Map());

    await listCopilotThreads({
      organizationId: ORGANIZATION_ID,
      userId: VIEWER_ID,
      scope: CopilotHistoryScope.AllMembers,
      cursor: null,
      limit: 30,
      database: fake.database,
    });

    expect(assertOrganizationRoleMock).toHaveBeenCalledWith(
      expect.objectContaining({
        allowedRoles: [OrganizationRole.Owner, OrganizationRole.Admin],
      }),
    );
    const { sql, params } = renderCondition(fake.queries[0]?.where);
    expect(params).toEqual([ORGANIZATION_ID]);
    expect(sql).toContain('"copilot_thread"."deleted_at" is null');
  });

  test("Deleted admits every role and lists only the viewer's deleted threads", async () => {
    const fake = fakeCopilotDatabase(new Map());

    await listCopilotThreads({
      organizationId: ORGANIZATION_ID,
      userId: VIEWER_ID,
      scope: CopilotHistoryScope.Deleted,
      cursor: null,
      limit: 30,
      database: fake.database,
    });

    expect(assertOrganizationRoleMock).toHaveBeenCalledWith(
      expect.objectContaining({
        allowedRoles: Object.values(OrganizationRole),
      }),
    );
    const { sql, params } = renderCondition(fake.queries[0]?.where);
    expect(params).toEqual([ORGANIZATION_ID, VIEWER_ID]);
    expect(sql).toContain('"copilot_thread"."deleted_at" is not null');
  });

  test("a Deleted page keysets on the deletion time and returns it as the cursor", async () => {
    const cursorAt = new Date("2026-09-24T10:00:00.000Z");
    const rows = [
      threadRow(
        "thread_2",
        new Date("2026-09-01T00:00:00.000Z"),
        new Date("2026-09-24T09:00:00.000Z"),
      ),
      threadRow(
        "thread_1",
        new Date("2026-09-20T00:00:00.000Z"),
        new Date("2026-09-24T08:00:00.000Z"),
      ),
    ];
    const fake = fakeCopilotDatabase(new Map([[copilotThread, rows]]));

    const page = await listCopilotThreads({
      organizationId: ORGANIZATION_ID,
      userId: VIEWER_ID,
      scope: CopilotHistoryScope.Deleted,
      cursor: { sortedAt: cursorAt, id: "thread_9" },
      limit: 1,
      database: fake.database,
    });

    const { sql } = renderCondition(fake.queries[0]?.where);
    expect(sql).toContain('"copilot_thread"."deleted_at" < $');
    expect(page.nextCursor).toEqual({
      sortedAt: new Date("2026-09-24T09:00:00.000Z"),
      id: "thread_2",
    });
  });

  test("a member refused All members never reaches the query", async () => {
    assertOrganizationRoleMock.mockRejectedValue(
      new OrganizationRoleRequiredError(),
    );
    const fake = fakeCopilotDatabase(new Map());

    await expect(
      listCopilotThreads({
        organizationId: ORGANIZATION_ID,
        userId: VIEWER_ID,
        scope: CopilotHistoryScope.AllMembers,
        cursor: null,
        limit: 30,
        database: fake.database,
      }),
    ).rejects.toBeInstanceOf(OrganizationRoleRequiredError);
    expect(fake.queries).toEqual([]);
  });

  test("a cursor keysets past the last row by time, then by id", async () => {
    const cursorAt = new Date("2026-09-24T10:00:00.000Z");
    const fake = fakeCopilotDatabase(new Map());

    await listCopilotThreads({
      organizationId: ORGANIZATION_ID,
      userId: VIEWER_ID,
      scope: CopilotHistoryScope.AllMembers,
      cursor: { sortedAt: cursorAt, id: "thread_9" },
      limit: 30,
      database: fake.database,
    });

    const { params } = renderCondition(fake.queries[0]?.where);
    expect(params).toContain("thread_9");
    expect(
      params.filter((param) => param === cursorAt.toISOString()),
    ).toHaveLength(2);
  });

  test("returns a next cursor only when a row beyond the page came back", async () => {
    const rows = [
      threadRow("thread_3", new Date("2026-09-24T12:00:00.000Z")),
      threadRow("thread_2", new Date("2026-09-24T11:00:00.000Z")),
      threadRow("thread_1", new Date("2026-09-24T10:00:00.000Z")),
    ];

    const full = await listCopilotThreads({
      organizationId: ORGANIZATION_ID,
      userId: VIEWER_ID,
      scope: CopilotHistoryScope.Mine,
      cursor: null,
      limit: 2,
      database: fakeCopilotDatabase(new Map([[copilotThread, rows]])).database,
    });
    const last = await listCopilotThreads({
      organizationId: ORGANIZATION_ID,
      userId: VIEWER_ID,
      scope: CopilotHistoryScope.Mine,
      cursor: null,
      limit: 3,
      database: fakeCopilotDatabase(new Map([[copilotThread, rows]])).database,
    });

    expect(full.threads.map((thread) => thread.id)).toEqual([
      "thread_3",
      "thread_2",
    ]);
    expect(full.nextCursor).toEqual({
      sortedAt: new Date("2026-09-24T11:00:00.000Z"),
      id: "thread_2",
    });
    expect(full.threads[0]?.author).toEqual({
      userId: VIEWER_ID,
      name: "Sam Viewer",
    });
    expect(last.threads).toHaveLength(3);
    expect(last.nextCursor).toBeNull();
  });
});
