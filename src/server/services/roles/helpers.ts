import { and, asc, count, eq, inArray, max, ne, sql } from "drizzle-orm";
import { SIMULATION_KIND_ENABLED } from "@/lib/constants/assessment-kinds";
import {
  AssessmentKind,
  CodeTaskType,
  RoleAssessmentStatus,
} from "@/lib/enums/assessments";
import { OrganizationAiKeyMissingError } from "@/lib/errors/ai-keys";
import {
  AssessmentKindMismatchError,
  SimulationUnavailableError,
} from "@/lib/errors/assessments";
import { toAiKeyProviders } from "@/lib/helpers/ai-key/to-ai-key-providers";
import { toRankingWeightPreset } from "@/lib/helpers/ranking/ranking-weights";
import { toAssessmentEvals } from "@/lib/helpers/assessment-evals/to-assessment-eval";
import { assertCodeTaskReferenceMatches } from "@/lib/helpers/assessments/assert-code-task-reference-matches";
import { findRoleAssessmentContentPublishBlocker } from "@/lib/helpers/assessments/find-role-assessment-content-publish-blocker";
import { resolveCodeTaskType } from "@/lib/helpers/assessments/resolve-code-task-type";
import { toCodeTaskType } from "@/lib/helpers/assessments/to-code-task-type";
import { toAssessmentKindFields } from "@/lib/helpers/assessments/to-assessment-kind-fields";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";
import { toRoleAssessmentStatus } from "@/lib/helpers/assessments/to-role-assessment-status";
import { normalizeRoleAssessmentSettings } from "@/lib/helpers/assessments/normalize-role-assessment-settings";
import { RoleNotFoundError } from "@/lib/errors/roles";
import { toRoleCategory } from "@/lib/helpers/roles/to-role-category";
import { toRoleStatus } from "@/lib/helpers/roles/to-role-status";
import type {
  CodeTaskReference,
  RoleAssessmentFollowUp,
  RoleAssessmentSettings,
  RoleAssessmentSuccessCriterion,
  SimulationExercise,
} from "@/lib/schemas";
import type {
  RemovedRoleAssessment,
  RoleAssessmentSummary,
  RoleSummary,
} from "@/lib/types/roles";
import type { DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  organizationAiKey,
  role,
  roleAssessment,
} from "@/server/db/schema";
import type { Role, RoleAssessment } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindRoleForOrganizationInput = {
  organizationId: string;
  roleId: string;
  database: DbOrTransaction;
};

type FindRoleAssessmentForOrganizationInput = {
  organizationId: string;
  roleAssessmentId: string;
  database: DbOrTransaction;
};

type ReadRoleAssessmentsInput = {
  organizationId: string;
  roleIds: string[];
  /** Archived rows too, after the others; otherwise non-archived rows only. */
  includeArchived: boolean;
  database: DbOrTransaction;
};

type AppendRoleAssessmentInput = {
  organizationId: string;
  actorUserId: string;
  roleId: string;
  title: string;
  settings: RoleAssessmentSettings;
  /** The scenario a simulation starts from; null for a code assessment. */
  exercises: SimulationExercise[] | null;
  body: string;
  stackTags: string[];
  /** As GitHub spells it, already checked against the workspace's installation. */
  templateRepositoryFullName: string | null;
  /** A code assessment's success criteria; empty for a simulation. */
  successCriteria: RoleAssessmentSuccessCriterion[];
  /** The grader-only facts the task type needs; null for General or a simulation. */
  codeTaskReference: CodeTaskReference | null;
  status: RoleAssessmentStatus;
  transaction: DbOrTransaction;
};

type AssertRoleAssessmentKindInput = {
  kind: AssessmentKind;
  codeTaskType: CodeTaskType | null;
  exercises: SimulationExercise[] | null;
  successCriteria: RoleAssessmentSuccessCriterion[];
  codeTaskReference: CodeTaskReference | null;
};

type AssertOrganizationHoldsAiKeysInput = {
  organizationId: string;
  settings: RoleAssessmentSettings;
  database: DbOrTransaction;
};

type NextRoleAssessmentPositionInput = {
  roleId: string;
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

type RoleAssessmentSettingsColumns = Omit<RoleAssessmentSettings, "followUp"> &
  Pick<
    RoleAssessment,
    "followUpEnabled" | "followUpWindowHours" | "followUpQuestions"
  >;

type ToRoleSummaryInput = {
  row: Role;
  activeCandidateCount: number;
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
    .where(and(eq(role.id, roleId), eq(role.organizationId, organizationId)))
    .limit(1);

  return row ?? null;
}

// Every write to a role's assessment order takes this first, so two of them
// queue rather than racing for the same position.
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

// Scoped by organization rather than by id alone, so an id guessed from another
// workspace reads as missing rather than as forbidden.
/** One role assessment of a workspace, or null when the workspace has no such row. */
export async function findRoleAssessmentForOrganization({
  organizationId,
  roleAssessmentId,
  database,
}: FindRoleAssessmentForOrganizationInput): Promise<RoleAssessment | null> {
  const [row] = await database
    .select()
    .from(roleAssessment)
    .where(
      and(
        eq(roleAssessment.id, roleAssessmentId),
        eq(roleAssessment.organizationId, organizationId),
      ),
    )
    .limit(1);

  return row ?? null;
}

// The first statement of every content write. Two managers saving an issued
// assessment at once would otherwise both compute the same next version.
/** One role assessment of a workspace, locked until the transaction ends. */
export async function lockRoleAssessmentForOrganization({
  organizationId,
  roleAssessmentId,
  database,
}: FindRoleAssessmentForOrganizationInput): Promise<RoleAssessment | null> {
  const [row] = await database
    .select()
    .from(roleAssessment)
    .where(
      and(
        eq(roleAssessment.id, roleAssessmentId),
        eq(roleAssessment.organizationId, organizationId),
      ),
    )
    .limit(1)
    .for("update");

  return row ?? null;
}

/** A role assessment row's follow-up columns as one follow-up setting. */
export function toRoleAssessmentFollowUp(
  row: RoleAssessment,
): RoleAssessmentFollowUp {
  return {
    enabled: row.followUpEnabled,
    windowHours: row.followUpWindowHours,
    questions: row.followUpQuestions,
  };
}

/** Normalised settings split into the role assessment columns that store them. */
export function toRoleAssessmentColumns(
  settings: RoleAssessmentSettings,
): RoleAssessmentSettingsColumns {
  const { followUp, ...rest } = normalizeRoleAssessmentSettings(settings);
  return {
    ...rest,
    followUpEnabled: followUp.enabled,
    followUpWindowHours: followUp.windowHours,
    followUpQuestions: followUp.questions,
  };
}

/** Why a role assessment can't be made active yet, or null when it can. */
export function findRoleAssessmentPublishBlocker(
  row: RoleAssessment,
): string | null {
  return findRoleAssessmentContentPublishBlocker({
    kind: toAssessmentKindFields(row).kind,
    body: row.body,
    exercises: row.exercises,
    timeLimitMinutes: row.timeLimitMinutes,
    codeTaskType: toCodeTaskType(row.codeTaskType),
    codeTaskReference: row.codeTaskReference,
    templateRepositoryFullName: row.templateRepositoryFullName,
  });
}

/** Flatten a role assessment row into the shape pages render. */
export function toRoleAssessmentSummary(
  row: RoleAssessment,
): RoleAssessmentSummary {
  const { kind, environment } = toAssessmentKindFields(row);
  return {
    id: row.id,
    roleId: row.roleId,
    title: row.title,
    status: toRoleAssessmentStatus(row.status),
    stackTags: row.stackTags,
    templateRepositoryFullName: row.templateRepositoryFullName,
    version: row.version,
    firstIssuedAt: row.firstIssuedAt,
    settings: {
      kind,
      codeTaskType: toCodeTaskType(row.codeTaskType),
      format: toAssessmentFormat(row.format),
      expectedHours: row.expectedHours,
      deadlineDays: row.deadlineDays,
      timeLimitMinutes: row.timeLimitMinutes,
      startWindowHours: row.startWindowHours,
      environment,
      enabledEvals: toAssessmentEvals(row.enabledEvals),
      aiKeyProviders: toAiKeyProviders(row.aiKeyProviders),
      aiBudgetUsd: row.aiBudgetUsd,
      followUp: toRoleAssessmentFollowUp(row),
      rankingWeightPreset: toRankingWeightPreset(row.rankingWeightPreset),
    },
    exercises: row.exercises,
    exercisesLastTestedHash: row.exercisesLastTestedHash,
    successCriteria: row.successCriteria,
    codeTaskReference: row.codeTaskReference,
    publishBlocker: findRoleAssessmentPublishBlocker(row),
    updatedAt: row.updatedAt,
  };
}

/** The assessments each of the given roles hosts: non-archived ones in the role's order, then archived ones by their last position. */
export async function readRoleAssessments({
  organizationId,
  roleIds,
  includeArchived,
  database,
}: ReadRoleAssessmentsInput): Promise<RoleAssessmentSummary[]> {
  if (roleIds.length === 0) return [];

  const rows = await database
    .select()
    .from(roleAssessment)
    .where(
      and(
        eq(roleAssessment.organizationId, organizationId),
        inArray(roleAssessment.roleId, roleIds),
        includeArchived
          ? undefined
          : ne(roleAssessment.status, RoleAssessmentStatus.Archived),
      ),
    )
    .orderBy(
      asc(roleAssessment.roleId),
      sql`${roleAssessment.status} = ${RoleAssessmentStatus.Archived}`,
      asc(roleAssessment.position),
    );

  return rows.map(toRoleAssessmentSummary);
}

/** The position after a role's last non-archived assessment, inside the caller's transaction. */
export async function nextRoleAssessmentPosition({
  roleId,
  transaction,
}: NextRoleAssessmentPositionInput): Promise<number> {
  const [last] = await transaction
    .select({ position: max(roleAssessment.position) })
    .from(roleAssessment)
    .where(
      and(
        eq(roleAssessment.roleId, roleId),
        ne(roleAssessment.status, RoleAssessmentStatus.Archived),
      ),
    );
  return (last?.position ?? -1) + 1;
}

// Checked on save only: a key removed later fails the candidate's requests for
// that provider at the proxy rather than blocking unrelated settings edits.
/** Throw when role assessment settings give out a provider the workspace holds no key for. */
export async function assertOrganizationHoldsAiKeys({
  organizationId,
  settings,
  database,
}: AssertOrganizationHoldsAiKeysInput): Promise<void> {
  if (settings.aiKeyProviders.length === 0) return;

  const held = await database
    .select({ provider: organizationAiKey.provider })
    .from(organizationAiKey)
    .where(
      and(
        eq(organizationAiKey.organizationId, organizationId),
        inArray(organizationAiKey.provider, settings.aiKeyProviders),
      ),
    );
  if (held.length < settings.aiKeyProviders.length) {
    throw new OrganizationAiKeyMissingError();
  }
}

// The table checks refuse the same mismatch, but as a constraint violation
// rather than an error a manager can read.
/** Throw when a simulation is switched off here, or content does not match the kind and task type. */
export function assertRoleAssessmentKind({
  kind,
  codeTaskType,
  exercises,
  successCriteria,
  codeTaskReference,
}: AssertRoleAssessmentKindInput): void {
  if (kind === AssessmentKind.Simulation && !SIMULATION_KIND_ENABLED) {
    throw new SimulationUnavailableError();
  }
  if ((kind === AssessmentKind.Simulation) !== (exercises !== null)) {
    throw new AssessmentKindMismatchError(
      kind === AssessmentKind.Simulation
        ? "A job simulation needs a scenario"
        : "Only a job simulation has a scenario",
    );
  }
  if (kind !== AssessmentKind.Code && successCriteria.length > 0) {
    throw new AssessmentKindMismatchError(
      "Only a code assessment has success criteria",
    );
  }
  assertCodeTaskReferenceMatches({ kind, codeTaskType, codeTaskReference });
}

/** Put a new assessment at the end of a role's assessments with the given settings and content, inside the caller's transaction. */
export async function appendRoleAssessment({
  organizationId,
  actorUserId,
  roleId,
  title,
  settings,
  exercises,
  body,
  stackTags,
  templateRepositoryFullName,
  successCriteria,
  codeTaskReference,
  status,
  transaction,
}: AppendRoleAssessmentInput): Promise<RoleAssessment> {
  assertRoleAssessmentKind({
    kind: settings.kind,
    codeTaskType: settings.codeTaskType,
    exercises,
    successCriteria,
    codeTaskReference,
  });
  await lockRoleForOrganization({
    organizationId,
    roleId,
    database: transaction,
  });
  await assertOrganizationHoldsAiKeys({
    organizationId,
    settings,
    database: transaction,
  });
  const position = await nextRoleAssessmentPosition({ roleId, transaction });

  const [row] = await transaction
    .insert(roleAssessment)
    .values({
      ...toRoleAssessmentColumns(settings),
      // Stored resolved, so only rows from before task types ever read null.
      codeTaskType:
        settings.kind === AssessmentKind.Code
          ? resolveCodeTaskType(settings.codeTaskType)
          : null,
      exercises,
      organizationId,
      roleId,
      title,
      body,
      stackTags,
      templateRepositoryFullName,
      successCriteria,
      codeTaskReference,
      status,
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
      .set({ status: RoleAssessmentStatus.Archived })
      .where(eq(roleAssessment.id, roleAssessmentId));
    return { isArchived: true };
  }

  await transaction
    .delete(roleAssessment)
    .where(eq(roleAssessment.id, roleAssessmentId));
  return { isArchived: false };
}

/** Close the gaps a removal leaves in a role's non-archived positions, inside the caller's transaction. */
export async function renumberRoleAssessments({
  roleId,
  transaction,
}: RenumberRoleAssessmentsInput): Promise<void> {
  const remaining = await transaction
    .select({ id: roleAssessment.id, position: roleAssessment.position })
    .from(roleAssessment)
    .where(
      and(
        eq(roleAssessment.roleId, roleId),
        ne(roleAssessment.status, RoleAssessmentStatus.Archived),
      ),
    )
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
  activeCandidateCount,
}: ToRoleSummaryInput): RoleSummary {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    status: toRoleStatus(row.status),
    category: toRoleCategory(row.category),
    activeCandidateCount,
    createdAt: row.createdAt,
  };
}
