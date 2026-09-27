import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNull,
  max,
  ne,
  notExists,
  sql,
} from "drizzle-orm";
import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import { toAssessmentEvals } from "@/lib/helpers/assessment-evals/to-assessment-eval";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";
import { normalizeRoleAssessmentSettings } from "@/lib/helpers/assessments/normalize-role-assessment-settings";
import { BriefAlreadyOnRoleError, RoleNotFoundError } from "@/lib/errors/roles";
import { toRoleCategory } from "@/lib/helpers/roles/to-role-category";
import { toRoleStatus } from "@/lib/helpers/roles/to-role-status";
import type { RoleAssessmentSettings } from "@/lib/schemas";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";
import type {
  RemovedRoleAssessment,
  RoleAssessmentSummary,
  RoleName,
  RoleSummary,
} from "@/lib/types/roles";
import type { DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentBrief,
  role,
  roleAssessment,
} from "@/server/db/schema";
import type {
  AssessmentBrief,
  Role,
  RoleAssessment,
} from "@/server/db/types";
import { toAssessmentBriefSummary } from "@/server/services/assessment-briefs/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindRoleForOrganizationInput = {
  organizationId: string;
  roleId: string;
  database: DbOrTransaction;
};

type ReadRoleAssessmentsInput = {
  organizationId: string;
  roleIds: string[];
  /** Archived rows too, after the active ones; otherwise active rows only. */
  includeArchived: boolean;
  database: DbOrTransaction;
};

type ToRoleAssessmentSummaryInput = {
  row: RoleAssessment;
  brief: AssessmentBrief;
};

type FindActiveRoleAssessmentInput = {
  roleId: string;
  briefId: string;
  database: DbOrTransaction;
};

type ReadBriefRolesInput = {
  organizationId: string;
  briefId: string;
  database: DbOrTransaction;
};

type ReadAvailableRoleBriefsInput = {
  organizationId: string;
  roleId: string;
  database: DbOrTransaction;
};

type AppendRoleAssessmentInput = {
  organizationId: string;
  actorUserId: string;
  roleId: string;
  briefId: string;
  settings: RoleAssessmentSettings;
  transaction: DbOrTransaction;
};

type TakeRoleAssessmentOffRoleInput = {
  roleAssessmentId: string;
  transaction: DbOrTransaction;
};

type RenumberRoleAssessmentsInput = {
  roleId: string;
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

// Every write to a role's assessments takes this first, so two of them queue
// rather than racing for the same position or the unique (role, brief) index.
/** Lock one role of a workspace until the transaction ends, or throw when it has none. */
export async function lockRoleForOrganization({
  organizationId,
  roleId,
  database,
}: FindRoleForOrganizationInput): Promise<void> {
  const [row] = await database
    .select({ id: role.id })
    .from(role)
    .where(and(eq(role.id, roleId), eq(role.organizationId, organizationId)))
    .limit(1)
    .for("update");
  if (!row) throw new RoleNotFoundError();
}

/** Flatten a role assessment row and its brief into the shape pages render. */
export function toRoleAssessmentSummary({
  row,
  brief,
}: ToRoleAssessmentSummaryInput): RoleAssessmentSummary {
  return {
    id: row.id,
    roleId: row.roleId,
    brief: toAssessmentBriefSummary(brief),
    settings: {
      format: toAssessmentFormat(row.format),
      expectedHours: row.expectedHours,
      deadlineDays: row.deadlineDays,
      timeLimitMinutes: row.timeLimitMinutes,
      startWindowHours: row.startWindowHours,
      environment: toAssessmentEnvironment(row.environment),
      enabledEvals: toAssessmentEvals(row.enabledEvals),
    },
    archivedAt: row.archivedAt,
  };
}

/** The assessments each of the given roles hosts: active ones in the role's order, then archived ones by their last position. */
export async function readRoleAssessments({
  organizationId,
  roleIds,
  includeArchived,
  database,
}: ReadRoleAssessmentsInput): Promise<RoleAssessmentSummary[]> {
  if (roleIds.length === 0) return [];

  const rows = await database
    .select({ row: roleAssessment, brief: assessmentBrief })
    .from(roleAssessment)
    .innerJoin(assessmentBrief, eq(assessmentBrief.id, roleAssessment.briefId))
    .where(
      and(
        eq(roleAssessment.organizationId, organizationId),
        inArray(roleAssessment.roleId, roleIds),
        includeArchived ? undefined : isNull(roleAssessment.archivedAt),
      ),
    )
    .orderBy(
      asc(roleAssessment.roleId),
      sql`${roleAssessment.archivedAt} is not null`,
      asc(roleAssessment.position),
    );

  return rows.map(toRoleAssessmentSummary);
}

/** The role's active assessment of one brief, or null when it gives that brief out no longer. */
export async function findActiveRoleAssessment({
  roleId,
  briefId,
  database,
}: FindActiveRoleAssessmentInput): Promise<RoleAssessment | null> {
  const [row] = await database
    .select()
    .from(roleAssessment)
    .where(
      and(
        eq(roleAssessment.roleId, roleId),
        eq(roleAssessment.briefId, briefId),
        isNull(roleAssessment.archivedAt),
      ),
    )
    .limit(1);

  return row ?? null;
}

/** The roles that give out one brief today, by name. */
export async function readBriefRoles({
  organizationId,
  briefId,
  database,
}: ReadBriefRolesInput): Promise<RoleName[]> {
  return database
    .select({ roleId: role.id, name: role.name })
    .from(roleAssessment)
    .innerJoin(role, eq(role.id, roleAssessment.roleId))
    .where(
      and(
        eq(roleAssessment.organizationId, organizationId),
        eq(roleAssessment.briefId, briefId),
        isNull(roleAssessment.archivedAt),
      ),
    )
    .orderBy(asc(role.name));
}

// Drafts are offered too, so a brief can sit on a role while it is still being
// written; its cells only offer Send once it is made active. An archived role
// assessment's brief is offered again, and adding it brings the row back.
/** The workspace's non-archived briefs a role does not give out, newest first. */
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
            .select({ id: roleAssessment.id })
            .from(roleAssessment)
            .where(
              and(
                eq(roleAssessment.roleId, roleId),
                eq(roleAssessment.briefId, assessmentBrief.id),
                isNull(roleAssessment.archivedAt),
              ),
            ),
        ),
      ),
    )
    .orderBy(desc(assessmentBrief.createdAt));

  return rows.map(toAssessmentBriefSummary);
}

// The unique (role, brief) index spans archived rows, so a brief taken off
// with attempts comes back as the same row and its old column rejoins it.
/** Put one brief at the end of a role's assessments with the given settings, inside the caller's transaction. */
export async function appendRoleAssessment({
  organizationId,
  actorUserId,
  roleId,
  briefId,
  settings,
  transaction,
}: AppendRoleAssessmentInput): Promise<RoleAssessment> {
  await lockRoleForOrganization({ organizationId, roleId, database: transaction });

  const [existing] = await transaction
    .select({ id: roleAssessment.id, archivedAt: roleAssessment.archivedAt })
    .from(roleAssessment)
    .where(and(eq(roleAssessment.roleId, roleId), eq(roleAssessment.briefId, briefId)))
    .limit(1);
  if (existing && existing.archivedAt === null) throw new BriefAlreadyOnRoleError();

  const [last] = await transaction
    .select({ position: max(roleAssessment.position) })
    .from(roleAssessment)
    .where(and(eq(roleAssessment.roleId, roleId), isNull(roleAssessment.archivedAt)));
  const position = (last?.position ?? -1) + 1;
  const normalized = normalizeRoleAssessmentSettings(settings);

  const [row] = existing
    ? await transaction
        .update(roleAssessment)
        .set({ ...normalized, position, archivedAt: null })
        .where(eq(roleAssessment.id, existing.id))
        .returning()
    : await transaction
        .insert(roleAssessment)
        .values({
          ...normalized,
          organizationId,
          roleId,
          briefId,
          position,
          createdByUserId: actorUserId,
        })
        .returning();
  if (!row) throw new RoleNotFoundError();
  return row;
}

// An attempt holds its role assessment by a restricting key, so one with any
// is archived rather than deleted and its column stays on the role page.
/** Archive a role assessment that has attempts or delete one that has none, inside the caller's transaction. */
export async function takeRoleAssessmentOffRole({
  roleAssessmentId,
  transaction,
}: TakeRoleAssessmentOffRoleInput): Promise<RemovedRoleAssessment> {
  const [attempts] = await transaction
    .select({ total: count() })
    .from(assessment)
    .where(eq(assessment.roleAssessmentId, roleAssessmentId));

  if ((attempts?.total ?? 0) > 0) {
    await transaction
      .update(roleAssessment)
      .set({ archivedAt: new Date() })
      .where(eq(roleAssessment.id, roleAssessmentId));
    return { isArchived: true };
  }

  await transaction.delete(roleAssessment).where(eq(roleAssessment.id, roleAssessmentId));
  return { isArchived: false };
}

/** Close the gaps a removal leaves in a role's active positions, inside the caller's transaction. */
export async function renumberRoleAssessments({
  roleId,
  transaction,
}: RenumberRoleAssessmentsInput): Promise<void> {
  const remaining = await transaction
    .select({ id: roleAssessment.id, position: roleAssessment.position })
    .from(roleAssessment)
    .where(and(eq(roleAssessment.roleId, roleId), isNull(roleAssessment.archivedAt)))
    .orderBy(asc(roleAssessment.position));

  for (const [position, entry] of remaining.entries()) {
    if (entry.position === position) continue;
    await transaction
      .update(roleAssessment)
      .set({ position })
      .where(eq(roleAssessment.id, entry.id));
  }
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
