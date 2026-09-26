import { and, desc, eq, isNotNull, lt, or } from "drizzle-orm";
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

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A thread that never got a message has no `lastMessageAt` and never lists. Reading
// every member's threads is a manager's act, checked before the query runs.
/** Workspace threads the viewer may open, newest activity first, one page at a time. */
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

  // One extra row says whether another page exists without a count query.
  const rows = await database
    .select({
      id: copilotThread.id,
      title: copilotThread.title,
      lastMessageAt: copilotThread.lastMessageAt,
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
        scope === CopilotHistoryScope.Mine
          ? eq(copilotThread.createdByUserId, userId)
          : undefined,
        cursor === null
          ? undefined
          : or(
              lt(copilotThread.lastMessageAt, cursor.lastMessageAt),
              and(
                eq(copilotThread.lastMessageAt, cursor.lastMessageAt),
                lt(copilotThread.id, cursor.id),
              ),
            ),
      ),
    )
    .orderBy(desc(copilotThread.lastMessageAt), desc(copilotThread.id))
    .limit(limit + 1);

  const threads = rows
    .slice(0, limit)
    .flatMap<CopilotThreadSummary>((row) =>
      row.lastMessageAt === null
        ? []
        : [
            {
              id: row.id,
              title: row.title,
              lastMessageAt: row.lastMessageAt,
              createdAt: row.createdAt,
              author: { userId: row.authorUserId, name: row.authorName },
            },
          ],
    );
  const last = threads.at(-1);

  return {
    threads,
    nextCursor:
      rows.length > limit && last !== undefined
        ? { lastMessageAt: last.lastMessageAt, id: last.id }
        : null,
  };
}
