import { and, eq } from "drizzle-orm";
import { toRoleCategory } from "@/lib/helpers/roles/to-role-category";
import { toRoleStatus } from "@/lib/helpers/roles/to-role-status";
import type { RoleSummary } from "@/lib/types/roles";
import type { DbOrTransaction } from "@/server/db/client";
import { role } from "@/server/db/schema";
import type { Role } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindRoleForOrganizationInput = {
  organizationId: string;
  roleId: string;
  database: DbOrTransaction;
};

type ToRoleSummaryInput = {
  row: Role;
  activeLeadCount: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Scoped by organization rather than by id alone, so a role id guessed from
// another workspace reads as missing rather than as forbidden.
/** One role of a workspace, or null when the workspace has no such row. */
export async function findRoleForOrganization({
  organizationId,
  roleId,
  database,
}: FindRoleForOrganizationInput): Promise<Role | null> {
  const [row] = await database
    .select()
    .from(role)
    .where(
      and(
        eq(role.id, roleId),
        eq(role.organizationId, organizationId),
      ),
    )
    .limit(1);

  return row ?? null;
}

/** Flatten a role row plus its counts into the shape pages render. */
export function toRoleSummary({
  row,
  activeLeadCount,
}: ToRoleSummaryInput): RoleSummary {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    status: toRoleStatus(row.status),
    category: toRoleCategory(row.category),
    activeLeadCount,
    createdAt: row.createdAt,
  };
}
