import { and, eq } from "drizzle-orm";
import { RoleCandidateNoteNotAuthorError, RoleCandidateNoteNotFoundError } from "@/lib/errors/role-candidates";
import type { RoleCandidateNoteView } from "@/lib/types/role-candidates";
import { db, type DbOrTransaction } from "@/server/db/client";
import { roleCandidateNote, user } from "@/server/db/schema";
import { findRoleCandidateNoteForOrganization } from "@/server/services/role-candidates/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UpdateRoleCandidateNoteServiceInput = {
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
export async function updateRoleCandidateNote({
  organizationId,
  actorUserId,
  noteId,
  body,
  database = db,
}: UpdateRoleCandidateNoteServiceInput): Promise<RoleCandidateNoteView> {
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

  const [updated] = await database
    .update(roleCandidateNote)
    .set({ body })
    .where(eq(roleCandidateNote.id, noteId))
    .returning();
  if (!updated) throw new RoleCandidateNoteNotFoundError();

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
