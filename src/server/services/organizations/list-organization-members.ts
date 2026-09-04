import { asc, eq } from "drizzle-orm";
import { toOrganizationRole } from "@/lib/helpers/organizations/to-organization-role";
import type { WorkspaceMemberRow } from "@/lib/types/organizations";
import { db, type DbOrTransaction } from "@/server/db/client";
import { member, user } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListOrganizationMembersInput = {
  organizationId: string;
  actorUserId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Everyone in a workspace, in the order they joined. */
export async function listOrganizationMembers({
  organizationId,
  actorUserId,
  database = db,
}: ListOrganizationMembersInput): Promise<WorkspaceMemberRow[]> {
  await assertOrganizationMember({ organizationId, userId: actorUserId, database });

  const rows = await database
    .select({
      memberId: member.id,
      userId: user.id,
      name: user.name,
      email: user.email,
      image: user.image,
      role: member.role,
      joinedAt: member.createdAt,
    })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(eq(member.organizationId, organizationId))
    .orderBy(asc(member.createdAt));

  return rows.map((row) => ({ ...row, role: toOrganizationRole(row.role) }));
}
