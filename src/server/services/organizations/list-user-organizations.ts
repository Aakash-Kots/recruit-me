import { asc, eq } from "drizzle-orm";
import type { WorkspaceSummary } from "@/lib/types/organizations";
import { db, type DbOrTransaction } from "@/server/db/client";
import { member, organization } from "@/server/db/schema";
import { toWorkspaceSummary } from "@/server/services/organizations/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListUserOrganizationsInput = {
  userId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Every workspace the user belongs to, oldest membership first. */
export async function listUserOrganizations({
  userId,
  database = db,
}: ListUserOrganizationsInput): Promise<WorkspaceSummary[]> {
  const rows = await database
    .select({ organization, role: member.role })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(eq(member.userId, userId))
    .orderBy(asc(member.createdAt));

  return rows.map(toWorkspaceSummary);
}
