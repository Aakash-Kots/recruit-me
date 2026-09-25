import { and, desc, eq, isNotNull } from "drizzle-orm";
import type { AssessmentChatThreadSummary } from "@/lib/types/recruiter-chat";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { copilotThread, user } from "@/server/db/schema";
import { findWorkbenchAssessmentForOrganization } from "@/server/services/workbench/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListAssessmentChatThreadsServiceInput = {
  userId: string;
  organizationId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A thread opened but never sent to has no `lastMessageAt` and stays out of the list.
/** The user's own chat threads in the org for the switcher, newest activity first. */
export async function listAssessmentChatThreads({
  userId,
  organizationId,
  assessmentId,
  database = dbRead,
}: ListAssessmentChatThreadsServiceInput): Promise<
  AssessmentChatThreadSummary[]
> {
  await findWorkbenchAssessmentForOrganization({
    organizationId,
    actorUserId: userId,
    assessmentId,
    database,
  });

  const rows = await database
    .select({
      id: copilotThread.id,
      title: copilotThread.title,
      createdByName: user.name,
      lastMessageAt: copilotThread.lastMessageAt,
      createdAt: copilotThread.createdAt,
    })
    .from(copilotThread)
    .leftJoin(user, eq(user.id, copilotThread.createdByUserId))
    .where(
      and(
        eq(copilotThread.organizationId, organizationId),
        eq(copilotThread.createdByUserId, userId),
        isNotNull(copilotThread.lastMessageAt),
      ),
    )
    .orderBy(desc(copilotThread.lastMessageAt));

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    createdByName: row.createdByName,
    lastMessageAt: (row.lastMessageAt ?? row.createdAt).toISOString(),
  }));
}
