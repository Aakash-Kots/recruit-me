import { and, count, desc, eq } from "drizzle-orm";
import { LeadStatus } from "@/lib/enums/leads";
import type { RoleSummary } from "@/lib/types/roles";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { lead, role, roleStage } from "@/server/db/schema";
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

  // Grouped counts rather than a count per role: the list is unbounded, so
  // one query each keeps it at three round trips however many roles exist.
  const [stageCounts, leadCounts] = await Promise.all([
    database
      .select({ roleId: roleStage.roleId, total: count() })
      .from(roleStage)
      .innerJoin(role, eq(role.id, roleStage.roleId))
      .where(eq(role.organizationId, organizationId))
      .groupBy(roleStage.roleId),
    database
      .select({ roleId: lead.roleId, total: count() })
      .from(lead)
      .where(
        and(
          eq(lead.organizationId, organizationId),
          eq(lead.status, LeadStatus.Active),
        ),
      )
      .groupBy(lead.roleId),
  ]);

  const stageCountByRole = new Map(
    stageCounts.map((row) => [row.roleId, row.total]),
  );
  const leadCountByRole = new Map(
    leadCounts.map((row) => [row.roleId, row.total]),
  );

  return rows.map((row) =>
    toRoleSummary({
      row,
      stageCount: stageCountByRole.get(row.id) ?? 0,
      activeLeadCount: leadCountByRole.get(row.id) ?? 0,
    }),
  );
}
