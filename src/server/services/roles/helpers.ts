import { and, eq } from "drizzle-orm";
import { toRoleCategory } from "@/lib/helpers/roles/to-role-category";
import { toRoleStageKind } from "@/lib/helpers/roles/to-role-stage-kind";
import { toRoleStatus } from "@/lib/helpers/roles/to-role-status";
import type {
  RoleStageSummary,
  RoleSummary,
} from "@/lib/types/roles";
import type { DbOrTransaction } from "@/server/db/client";
import { role, roleStage } from "@/server/db/schema";
import type { Role } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindRoleForOrganizationInput = {
  organizationId: string;
  roleId: string;
  database: DbOrTransaction;
};

type ListRoleStageSummariesInput = {
  roleId: string;
  database: DbOrTransaction;
};

type ToRoleSummaryInput = {
  row: Role;
  stageCount: number;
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

/** Every stage of one role, in the order the board renders them. */
export async function listRoleStageSummaries({
  roleId,
  database,
}: ListRoleStageSummariesInput): Promise<RoleStageSummary[]> {
  const rows = await database
    .select({
      id: roleStage.id,
      name: roleStage.name,
      kind: roleStage.kind,
      position: roleStage.position,
    })
    .from(roleStage)
    .where(eq(roleStage.roleId, roleId))
    .orderBy(roleStage.position);

  return rows.map((row) => ({ ...row, kind: toRoleStageKind(row.kind) }));
}

/** Flatten a role row plus its counts into the shape pages render. */
export function toRoleSummary({
  row,
  stageCount,
  activeLeadCount,
}: ToRoleSummaryInput): RoleSummary {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    status: toRoleStatus(row.status),
    category: toRoleCategory(row.category),
    stageCount,
    activeLeadCount,
    createdAt: row.createdAt,
  };
}
