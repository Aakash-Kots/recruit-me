import { count, eq } from "drizzle-orm";
import { LeadStatus } from "@/lib/enums/leads";
import { RoleNotFoundError } from "@/lib/errors/roles";
import type { RoleSettings } from "@/lib/types/roles";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { lead } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import {
  findRoleForOrganization,
  listRoleStageSummaries,
  toRoleSummary,
} from "@/server/services/roles/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadRoleSettingsInput = {
  organizationId: string;
  actorUserId: string;
  roleId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** One role and its stages, with what deleting each stage would displace. */
export async function loadRoleSettings({
  organizationId,
  actorUserId,
  roleId,
  database = dbRead,
}: LoadRoleSettingsInput): Promise<RoleSettings> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const row = await findRoleForOrganization({
    organizationId,
    roleId,
    database,
  });
  if (!row) throw new RoleNotFoundError();

  // Grouped by stage and status at once: the editor needs the per-stage total
  // across every status, and the header needs the active total.
  const [stages, leadCounts] = await Promise.all([
    listRoleStageSummaries({ roleId, database }),
    database
      .select({
        stageId: lead.currentStageId,
        status: lead.status,
        total: count(),
      })
      .from(lead)
      .where(eq(lead.roleId, roleId))
      .groupBy(lead.currentStageId, lead.status),
  ]);

  const leadCountByStage = leadCounts.reduce(
    (totals, entry) =>
      totals.set(entry.stageId, (totals.get(entry.stageId) ?? 0) + entry.total),
    new Map<string, number>(),
  );
  const activeLeadCount = leadCounts
    .filter((entry) => entry.status === LeadStatus.Active)
    .reduce((total, entry) => total + entry.total, 0);

  return {
    role: toRoleSummary({
      row,
      stageCount: stages.length,
      activeLeadCount,
    }),
    stages: stages.map((stage) => ({
      ...stage,
      leadCount: leadCountByStage.get(stage.id) ?? 0,
    })),
  };
}
