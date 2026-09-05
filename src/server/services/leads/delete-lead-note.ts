import { eq } from "drizzle-orm";
import { LeadNoteNotAuthorError, LeadNoteNotFoundError } from "@/lib/errors/leads";
import { db, type DbOrTransaction } from "@/server/db/client";
import { leadNote } from "@/server/db/schema";
import { findLeadNoteForOrganization } from "@/server/services/leads/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DeleteLeadNoteServiceInput = {
  organizationId: string;
  actorUserId: string;
  noteId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Remove a note, which only its own author may do. */
export async function deleteLeadNote({
  organizationId,
  actorUserId,
  noteId,
  database = db,
}: DeleteLeadNoteServiceInput): Promise<void> {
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

  await database.delete(leadNote).where(eq(leadNote.id, noteId));
}
