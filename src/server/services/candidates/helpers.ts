import { asc, inArray } from "drizzle-orm";
import type { DbOrTransaction } from "@/server/db/client";
import { roleStage } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadStageOrderByRoleInput = {
  roleIds: string[];
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Ids rather than positions: `position` is gapped, so a stage's ordinal is its
// index in this list, never the column.
/** Each role's stage ids in board order, keyed by role id. */
export async function readStageOrderByRole({
  roleIds,
  database,
}: ReadStageOrderByRoleInput): Promise<Map<string, string[]>> {
  if (roleIds.length === 0) return new Map();

  const rows = await database
    .select({ id: roleStage.id, roleId: roleStage.roleId })
    .from(roleStage)
    .where(inArray(roleStage.roleId, roleIds))
    .orderBy(asc(roleStage.position));

  return new Map(
    [...Map.groupBy(rows, (row) => row.roleId)].map(
      ([roleId, stages]) => [roleId, stages.map((stage) => stage.id)] as const,
    ),
  );
}
