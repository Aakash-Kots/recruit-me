import {
  and,
  desc,
  eq,
  isNotNull,
  isNull,
  lt,
  or,
  type SQL,
} from "drizzle-orm";
import { COPILOT_HISTORY_SCOPE_ROLES } from "@/lib/constants/copilot";
import { CopilotHistoryScope } from "@/lib/enums/copilot";
import type { CopilotThreadCursor } from "@/lib/schemas";
import type {
  CopilotThreadPage,
  CopilotThreadSummary,
} from "@/lib/types/copilot";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { copilotThread, user } from "@/server/db/schema";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListCopilotThreadsServiceInput = {
  organizationId: string;
  userId: string;
  scope: CopilotHistoryScope;
  cursor: CopilotThreadCursor | null;
  limit: number;
  database?: DbOrTransaction;
};

type ScopeConditionInput = {
  scope: CopilotHistoryScope;
  userId: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Which authors and deletion state a History scope admits. */
function toScopeCondition({
  scope,
  userId,
}: ScopeConditionInput): SQL | undefined {
  switch (scope) {
    case CopilotHistoryScope.Mine:
      return and(
        eq(copilotThread.createdByUserId, userId),
        isNull(copilotThread.deletedAt),
      );
    case CopilotHistoryScope.AllMembers:
      return isNull(copilotThread.deletedAt);
    case CopilotHistoryScope.Deleted:
      return and(
        eq(copilotThread.createdByUserId, userId),
        isNotNull(copilotThread.deletedAt),
      );
  }
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A thread that never got a message has no `lastMessageAt` and never lists. Reading
// every member's threads is a manager's act, checked before the query runs.
/** Workspace threads the scope admits, newest activity (or deletion) first, one page at a time. */
export async function listCopilotThreads({
  organizationId,
  userId,
  scope,
  cursor,
  limit,
  database = dbRead,
}: ListCopilotThreadsServiceInput): Promise<CopilotThreadPage> {
  await assertOrganizationRole({
    organizationId,
    userId,
    allowedRoles: COPILOT_HISTORY_SCOPE_ROLES[scope],
    database,
  });

  const isDeletedScope = scope === CopilotHistoryScope.Deleted;
  const sortColumn = isDeletedScope
    ? copilotThread.deletedAt
    : copilotThread.lastMessageAt;

  // One extra row says whether another page exists without a count query.
  const rows = await database
    .select({
      id: copilotThread.id,
      title: copilotThread.title,
      lastMessageAt: copilotThread.lastMessageAt,
      deletedAt: copilotThread.deletedAt,
      createdAt: copilotThread.createdAt,
      authorUserId: copilotThread.createdByUserId,
      authorName: user.name,
    })
    .from(copilotThread)
    .innerJoin(user, eq(user.id, copilotThread.createdByUserId))
    .where(
      and(
        eq(copilotThread.organizationId, organizationId),
        isNotNull(copilotThread.lastMessageAt),
        toScopeCondition({ scope, userId }),
        cursor === null
          ? undefined
          : or(
              lt(sortColumn, cursor.sortedAt),
              and(
                eq(sortColumn, cursor.sortedAt),
                lt(copilotThread.id, cursor.id),
              ),
            ),
      ),
    )
    .orderBy(desc(sortColumn), desc(copilotThread.id))
    .limit(limit + 1);

  const threads = rows.slice(0, limit).flatMap<CopilotThreadSummary>((row) =>
    row.lastMessageAt === null
      ? []
      : [
          {
            id: row.id,
            title: row.title,
            lastMessageAt: row.lastMessageAt,
            createdAt: row.createdAt,
            deletedAt: row.deletedAt,
            author: { userId: row.authorUserId, name: row.authorName },
          },
        ],
  );
  const last = threads.at(-1);
  const lastSortedAt =
    (isDeletedScope ? last?.deletedAt : last?.lastMessageAt) ?? null;

  return {
    threads,
    nextCursor:
      rows.length > limit && last !== undefined && lastSortedAt !== null
        ? { sortedAt: lastSortedAt, id: last.id }
        : null,
  };
}
