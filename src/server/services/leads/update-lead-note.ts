import { and, eq } from "drizzle-orm";
import { LeadNoteNotAuthorError, LeadNoteNotFoundError } from "@/lib/errors/leads";
import type { LeadNoteView } from "@/lib/types/leads";
import { db, type DbOrTransaction } from "@/server/db/client";
import { leadNote, user } from "@/server/db/schema";
import { findLeadNoteForOrganization } from "@/server/services/leads/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UpdateLeadNoteServiceInput = {
  organizationId: string;
  actorUserId: string;
  noteId: string;
  body: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Rewrite a note, which only its own author may do. */
export async function updateLeadNote({
  organizationId,
  actorUserId,
  noteId,
  body,
  database = db,
}: UpdateLeadNoteServiceInput): Promise<LeadNoteView> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const existing = await findLeadNoteForOrganization({
    organizationId,
    noteId,
    database,
  });
  if (!existing) throw new LeadNoteNotFoundError();
  if (existing.authorUserId !== actorUserId) throw new LeadNoteNotAuthorError();

  const [updated] = await database
    .update(leadNote)
    .set({ body })
    .where(eq(leadNote.id, noteId))
    .returning();
  if (!updated) throw new LeadNoteNotFoundError();

  const [author] = await database
    .select({ name: user.name })
    .from(user)
    .where(eq(user.id, actorUserId))
    .limit(1);

  return {
    id: updated.id,
    body: updated.body,
    authorUserId: updated.authorUserId,
    authorName: author?.name ?? null,
    createdAt: updated.createdAt,
    updatedAt: updated.updatedAt,
  };
}
