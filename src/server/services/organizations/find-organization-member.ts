import { and, eq } from "drizzle-orm";
import { db, type DbOrTransaction } from "@/server/db/client";
import { member } from "@/server/db/schema";
import type { OrganizationMember } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindOrganizationMemberInput = {
  organizationId: string;
  userId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** The user's membership row in a workspace, or null when they are not in it. */
export async function findOrganizationMember({
  organizationId,
  userId,
  database = db,
}: FindOrganizationMemberInput): Promise<OrganizationMember | null> {
  const [row] = await database
    .select()
    .from(member)
    .where(and(eq(member.organizationId, organizationId), eq(member.userId, userId)))
    .limit(1);
  return row ?? null;
}
