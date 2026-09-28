import { and, count, desc, eq } from "drizzle-orm";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import type { RoleSummary } from "@/lib/types/roles";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { roleCandidate, role } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { toRoleSummary } from "@/server/services/roles/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListRolesInput = {
  organizationId: string;
  actorUserId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Every role in a workspace, newest first, with the counts the list shows. */
export async function listRoles({
  organizationId,
  actorUserId,
  database = dbRead,
}: ListRolesInput): Promise<RoleSummary[]> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const rows = await database
    .select()
    .from(role)
    .where(eq(role.organizationId, organizationId))
    .orderBy(desc(role.createdAt));
  if (rows.length === 0) return [];

  // A grouped count rather than a count per role: the list is unbounded, so
  // one query keeps it at two round trips however many roles exist.
  const candidateCounts = await database
    .select({ roleId: roleCandidate.roleId, total: count() })
    .from(roleCandidate)
    .where(
      and(
        eq(roleCandidate.organizationId, organizationId),
        eq(roleCandidate.status, RoleCandidateStatus.Active),
      ),
    )
    .groupBy(roleCandidate.roleId);

  const candidateCountByRole = new Map(
    candidateCounts.map((row) => [row.roleId, row.total]),
  );

  return rows.map((row) =>
    toRoleSummary({
      row,
      activeCandidateCount: candidateCountByRole.get(row.id) ?? 0,
    }),
  );
}
