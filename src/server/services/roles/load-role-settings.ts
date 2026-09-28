import { and, count, eq } from "drizzle-orm";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { RoleNotFoundError } from "@/lib/errors/roles";
import type { RoleSettings } from "@/lib/types/roles";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { roleCandidate } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import {
  findRoleForOrganization,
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

/** One role as its settings page edits it, with its non-archived assessments. */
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

  const [[activeRoleCandidates], roleAssessments] = await Promise.all([
    database
      .select({ total: count() })
      .from(roleCandidate)
      .where(and(eq(roleCandidate.roleId, roleId), eq(roleCandidate.status, RoleCandidateStatus.Active))),
    readRoleAssessments({
      organizationId,
      roleIds: [roleId],
      includeArchived: false,
      database,
    }),
  ]);

  return {
    role: toRoleSummary({ row, activeCandidateCount: activeRoleCandidates?.total ?? 0 }),
    roleAssessments,
  };
}
