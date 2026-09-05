import { eq } from "drizzle-orm";
import { LeadNotFoundError, LeadWriteError } from "@/lib/errors/leads";
import type { LeadNoteView } from "@/lib/types/leads";
import { db, type DbOrTransaction } from "@/server/db/client";
import { leadNote, user } from "@/server/db/schema";
import { findLeadForOrganization } from "@/server/services/leads/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AddLeadNoteServiceInput = {
  organizationId: string;
  actorUserId: string;
  leadId: string;
  body: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Write a note on a lead, returned ready to render. */
export async function addLeadNote({
  organizationId,
  actorUserId,
  leadId,
  body,
  database = db,
}: AddLeadNoteServiceInput): Promise<LeadNoteView> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const row = await findLeadForOrganization({ organizationId, leadId, database });
  if (!row) throw new LeadNotFoundError();

  const [created] = await database
    .insert(leadNote)
    .values({ leadId, authorUserId: actorUserId, body })
    .returning();
  if (!created) throw new LeadWriteError();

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
