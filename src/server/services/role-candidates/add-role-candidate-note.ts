import { eq } from "drizzle-orm";
import { RoleCandidateNotFoundError, RoleCandidateWriteError } from "@/lib/errors/role-candidates";
import type { RoleCandidateNoteView } from "@/lib/types/role-candidates";
import { db, type DbOrTransaction } from "@/server/db/client";
import { roleCandidateNote, user } from "@/server/db/schema";
import { findRoleCandidateForOrganization } from "@/server/services/role-candidates/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AddRoleCandidateNoteServiceInput = {
  organizationId: string;
  actorUserId: string;
  roleCandidateId: string;
  body: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Write a note on a role candidate, returned ready to render. */
export async function addRoleCandidateNote({
  organizationId,
  actorUserId,
  roleCandidateId,
  body,
  database = db,
}: AddRoleCandidateNoteServiceInput): Promise<RoleCandidateNoteView> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const row = await findRoleCandidateForOrganization({ organizationId, roleCandidateId, database });
  if (!row) throw new RoleCandidateNotFoundError();

  const [created] = await database
    .insert(roleCandidateNote)
    .values({ roleCandidateId, authorUserId: actorUserId, body })
    .returning();
  if (!created) throw new RoleCandidateWriteError();

  const [author] = await database
    .select({ name: user.name })
    .from(user)
    .where(eq(user.id, actorUserId))
    .limit(1);

  return {
    id: created.id,
    body: created.body,
    authorUserId: actorUserId,
    authorName: author?.name ?? null,
    createdAt: created.createdAt,
    updatedAt: created.updatedAt,
  };
}
