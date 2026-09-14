import { desc, eq } from "drizzle-orm";
import type { AssessmentChatThreadSummary } from "@/lib/types/recruiter-chat";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessmentChatThread, user } from "@/server/db/schema";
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

/** Every chat thread on one assessment for the switcher, newest activity first. */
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
      id: assessmentChatThread.id,
      title: assessmentChatThread.title,
      createdByName: user.name,
      lastMessageAt: assessmentChatThread.lastMessageAt,
    })
    .from(assessmentChatThread)
    .leftJoin(user, eq(user.id, assessmentChatThread.createdByUserId))
    .where(eq(assessmentChatThread.assessmentId, assessmentId))
    .orderBy(desc(assessmentChatThread.lastMessageAt));

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    createdByName: row.createdByName,
    lastMessageAt: row.lastMessageAt.toISOString(),
  }));
}
