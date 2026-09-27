import { and, asc, desc, eq, inArray, max, ne, notExists } from "drizzle-orm";
import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import { BriefAlreadyOnRoleError, RoleNotFoundError } from "@/lib/errors/roles";
import { toRoleCategory } from "@/lib/helpers/roles/to-role-category";
import { toRoleStatus } from "@/lib/helpers/roles/to-role-status";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";
import type { RoleBriefRow, RoleName, RoleSummary } from "@/lib/types/roles";
import type { DbOrTransaction } from "@/server/db/client";
import { assessmentBrief, role, roleBrief } from "@/server/db/schema";
import type { Role } from "@/server/db/types";
import { toAssessmentBriefSummary } from "@/server/services/assessment-briefs/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindRoleForOrganizationInput = {
  organizationId: string;
  roleId: string;
  database: DbOrTransaction;
};

type ReadRoleBriefsInput = {
  organizationId: string;
  roleIds: string[];
  database: DbOrTransaction;
};

type ReadBriefRolesInput = {
  organizationId: string;
  briefId: string;
  database: DbOrTransaction;
};

type IsBriefOnRoleInput = {
  roleId: string;
  briefId: string;
  database: DbOrTransaction;
};

type ReadAvailableRoleBriefsInput = {
  organizationId: string;
  roleId: string;
  database: DbOrTransaction;
};

type AppendRoleBriefInput = {
  organizationId: string;
  actorUserId: string;
  roleId: string;
  briefId: string;
  transaction: DbOrTransaction;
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

/** The briefs each of the given roles gives out, in each role's order. */
export async function readRoleBriefs({
  organizationId,
  roleIds,
  database,
}: ReadRoleBriefsInput): Promise<RoleBriefRow[]> {
  if (roleIds.length === 0) return [];

  const rows = await database
    .select({ roleId: roleBrief.roleId, brief: assessmentBrief })
    .from(roleBrief)
    .innerJoin(assessmentBrief, eq(assessmentBrief.id, roleBrief.briefId))
    .where(
      and(
        eq(roleBrief.organizationId, organizationId),
        inArray(roleBrief.roleId, roleIds),
      ),
    )
    .orderBy(asc(roleBrief.roleId), asc(roleBrief.position));

  return rows.map((row) => ({
    roleId: row.roleId,
    brief: toAssessmentBriefSummary(row.brief),
  }));
}

/** The roles that give out one brief, by name. */
export async function readBriefRoles({
  organizationId,
  briefId,
  database,
}: ReadBriefRolesInput): Promise<RoleName[]> {
  return database
    .select({ roleId: role.id, name: role.name })
    .from(roleBrief)
    .innerJoin(role, eq(role.id, roleBrief.roleId))
    .where(
      and(
        eq(roleBrief.organizationId, organizationId),
        eq(roleBrief.briefId, briefId),
      ),
    )
    .orderBy(asc(role.name));
}

/** Whether the role gives out the brief. */
export async function isBriefOnRole({
  roleId,
  briefId,
  database,
}: IsBriefOnRoleInput): Promise<boolean> {
  const [row] = await database
    .select({ id: roleBrief.id })
    .from(roleBrief)
    .where(and(eq(roleBrief.roleId, roleId), eq(roleBrief.briefId, briefId)))
    .limit(1);

  return row !== undefined;
}

// Drafts are offered too, so a brief can sit on a role while it is still being
// written; its cells only offer Send once it is made active.
/** The workspace's non-archived briefs a role does not give out yet, newest first. */
export async function readAvailableRoleBriefs({
  organizationId,
  roleId,
  database,
}: ReadAvailableRoleBriefsInput): Promise<AssessmentBriefSummary[]> {
  const rows = await database
    .select()
    .from(assessmentBrief)
    .where(
      and(
        eq(assessmentBrief.organizationId, organizationId),
        ne(assessmentBrief.status, AssessmentBriefStatus.Archived),
        notExists(
          database
            .select({ id: roleBrief.id })
            .from(roleBrief)
            .where(
              and(
                eq(roleBrief.roleId, roleId),
                eq(roleBrief.briefId, assessmentBrief.id),
              ),
            ),
        ),
      ),
    )
    .orderBy(desc(assessmentBrief.createdAt));

  return rows.map(toAssessmentBriefSummary);
}

// The role row is locked first, the same lock setRoleBriefs takes, so an add
// never races a settings save or another add for the same position or brief.
/** Put one brief at the end of a role's list, inside the caller's transaction. */
export async function appendRoleBrief({
  organizationId,
  actorUserId,
  roleId,
  briefId,
  transaction,
}: AppendRoleBriefInput): Promise<void> {
  const [roleRow] = await transaction
    .select({ id: role.id })
    .from(role)
    .where(and(eq(role.id, roleId), eq(role.organizationId, organizationId)))
    .limit(1)
    .for("update");
  if (!roleRow) throw new RoleNotFoundError();

  if (await isBriefOnRole({ roleId, briefId, database: transaction })) {
    throw new BriefAlreadyOnRoleError();
  }

  const [last] = await transaction
    .select({ position: max(roleBrief.position) })
    .from(roleBrief)
    .where(eq(roleBrief.roleId, roleId));

  await transaction.insert(roleBrief).values({
    organizationId,
    roleId,
    briefId,
    position: (last?.position ?? -1) + 1,
    createdByUserId: actorUserId,
  });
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
