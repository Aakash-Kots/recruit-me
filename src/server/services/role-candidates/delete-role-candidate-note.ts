import { eq } from "drizzle-orm";
import { RoleCandidateNoteNotAuthorError, RoleCandidateNoteNotFoundError } from "@/lib/errors/role-candidates";
import { db, type DbOrTransaction } from "@/server/db/client";
import { roleCandidateNote } from "@/server/db/schema";
import { findRoleCandidateNoteForOrganization } from "@/server/services/role-candidates/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DeleteRoleCandidateNoteServiceInput = {
  organizationId: string;
  actorUserId: string;
  noteId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Remove a note, which only its own author may do. */
export async function deleteRoleCandidateNote({
  organizationId,
  actorUserId,
  noteId,
  database = db,
}: DeleteRoleCandidateNoteServiceInput): Promise<void> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const existing = await findRoleCandidateNoteForOrganization({
    organizationId,
    noteId,
    database,
  });
  if (!existing) throw new RoleCandidateNoteNotFoundError();
  if (existing.authorUserId !== actorUserId) throw new RoleCandidateNoteNotAuthorError();

  await database.delete(roleCandidateNote).where(eq(roleCandidateNote.id, noteId));
}
