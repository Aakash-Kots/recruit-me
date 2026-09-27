import { and, count, eq } from "drizzle-orm";
import { LeadStatus } from "@/lib/enums/leads";
import { RoleNotFoundError } from "@/lib/errors/roles";
import type { RoleSettings } from "@/lib/types/roles";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { lead } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import {
  findRoleForOrganization,
  readAvailableRoleBriefs,
  readRoleAssessments,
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

/** One role as its settings page edits it, with its active assessments and the briefs it could add. */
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

  const [[activeLeads], roleAssessments, availableBriefs] = await Promise.all([
    database
      .select({ total: count() })
      .from(lead)
      .where(and(eq(lead.roleId, roleId), eq(lead.status, LeadStatus.Active))),
    readRoleAssessments({
      organizationId,
      roleIds: [roleId],
      includeArchived: false,
      database,
    }),
    readAvailableRoleBriefs({ organizationId, roleId, database }),
  ]);

  return {
    role: toRoleSummary({ row, activeLeadCount: activeLeads?.total ?? 0 }),
    roleAssessments,
    availableBriefs,
  };
}
