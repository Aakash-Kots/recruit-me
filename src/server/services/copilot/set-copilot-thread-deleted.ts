import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { CopilotThreadNotFoundError } from "@/lib/errors/copilot";
import { db, type DbOrTransaction } from "@/server/db/client";
import { copilotThread } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SetCopilotThreadDeletedServiceInput = {
  organizationId: string;
  userId: string;
  threadId: string;
  /** True moves the thread to Deleted; false restores it. */
  isDeleted: boolean;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Only the author may delete or restore, so another member's thread, one already in
// the requested state, and one that never existed all read as the same not-found.
/** Soft-delete one of the member's own copilot threads, or restore it from Deleted. */
export async function setCopilotThreadDeleted({
  organizationId,
  userId,
  threadId,
  isDeleted,
  database = db,
}: SetCopilotThreadDeletedServiceInput): Promise<void> {
  await assertOrganizationMember({ organizationId, userId, database });
  const [updated] = await database
    .update(copilotThread)
    .set({ deletedAt: isDeleted ? new Date() : null })
    .where(
      and(
        eq(copilotThread.id, threadId),
        eq(copilotThread.organizationId, organizationId),
        eq(copilotThread.createdByUserId, userId),
        isDeleted
          ? isNull(copilotThread.deletedAt)
          : isNotNull(copilotThread.deletedAt),
      ),
    )
    .returning({ id: copilotThread.id });
  if (updated === undefined) throw new CopilotThreadNotFoundError();
}
