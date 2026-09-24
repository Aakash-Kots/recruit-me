import { and, eq, inArray } from "drizzle-orm";
import {
  RoleNotFoundError,
  RoleStageHasLeadsError,
  RoleStageNotFoundError,
  RoleStageRequiredError,
} from "@/lib/errors/roles";
import { repositionStages } from "@/lib/helpers/roles/reposition-stages";
import type { RoleStageEdit, StageReassignment } from "@/lib/schemas";
import type { RoleStageSummary } from "@/lib/types/roles";
import { db, type DbOrTransaction } from "@/server/db/client";
import { lead, leadStageTransition, roleStage } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import {
  findRoleForOrganization,
  listRoleStageSummaries,
} from "@/server/services/roles/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UpdateRoleStagesServiceInput = {
  organizationId: string;
  actorUserId: string;
  roleId: string;
  stages: RoleStageEdit[];
  reassignments: StageReassignment[];
  database?: DbOrTransaction;
};

type MoveLeadsOutOfDeletedStagesInput = {
  actorUserId: string;
  roleId: string;
  deletedIds: string[];
  keptIds: Set<string>;
  reassignments: StageReassignment[];
  transaction: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The restrict on lead.currentStageId means a stage still holding anybody
// cannot be dropped, so the editor has to say where those people go instead.
/** Send every lead in a stage about to disappear to its named replacement. */
async function moveLeadsOutOfDeletedStages({
  actorUserId,
  roleId,
  deletedIds,
  keptIds,
  reassignments,
  transaction,
}: MoveLeadsOutOfDeletedStagesInput): Promise<void> {
  if (deletedIds.length === 0) return;

  const stranded = await transaction
    .select({
      leadId: lead.id,
      currentStageId: lead.currentStageId,
      status: lead.status,
    })
    .from(lead)
    .where(
      and(
        eq(lead.roleId, roleId),
        inArray(lead.currentStageId, deletedIds),
      ),
    );

  for (const entry of stranded) {
    const reassignment = reassignments.find(
      (candidate) =>
        candidate.fromStageId === entry.currentStageId &&
        keptIds.has(candidate.toStageId),
    );
    if (!reassignment) throw new RoleStageHasLeadsError();

    await transaction
      .update(lead)
      .set({ currentStageId: reassignment.toStageId })
      .where(eq(lead.id, entry.leadId));

    await transaction.insert(leadStageTransition).values({
      leadId: entry.leadId,
      fromStageId: entry.currentStageId,
      toStageId: reassignment.toStageId,
      leadStatus: entry.status,
      movedByUserId: actorUserId,
    });
  }
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Rewrite a role's whole stage list: adds, renames, reorders and deletes. */
export async function updateRoleStages({
  organizationId,
  actorUserId,
  roleId,
  stages,
  reassignments,
  database = db,
}: UpdateRoleStagesServiceInput): Promise<RoleStageSummary[]> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });
  if (stages.length === 0) throw new RoleStageRequiredError();

  return database.transaction(async (transaction) => {
    const row = await findRoleForOrganization({
      organizationId,
      roleId,
      database: transaction,
    });
    if (!row) throw new RoleNotFoundError();

    const existing = await listRoleStageSummaries({
      roleId,
      database: transaction,
    });
    const existingIds = new Set(existing.map((stage) => stage.id));

    const keptIds = new Set(
      stages.flatMap((stage) => (stage.id === null ? [] : [stage.id])),
    );
    for (const keptId of keptIds) {
      if (!existingIds.has(keptId)) throw new RoleStageNotFoundError();
    }

    const deletedIds = existing
      .map((stage) => stage.id)
      .filter((stageId) => !keptIds.has(stageId));

    await moveLeadsOutOfDeletedStages({
      actorUserId,
      roleId,
      deletedIds,
      keptIds,
      reassignments,
      transaction,
    });

    if (deletedIds.length > 0) {
      await transaction
        .delete(roleStage)
        .where(inArray(roleStage.id, deletedIds));
    }

    const positioned = repositionStages(stages);

    // Two phases because (roleId, position) is unique: parking the kept
    // rows on negative positions first means a reorder never collides midway.
    for (const stage of positioned) {
      if (stage.id === null) continue;
      await transaction
        .update(roleStage)
        .set({ position: -stage.position })
        .where(eq(roleStage.id, stage.id));
    }
    for (const stage of positioned) {
      if (stage.id === null) continue;
      await transaction
        .update(roleStage)
        .set({ name: stage.name, kind: stage.kind, position: stage.position })
        .where(eq(roleStage.id, stage.id));
    }

    const added = positioned.filter((stage) => stage.id === null);
    if (added.length > 0) {
      await transaction.insert(roleStage).values(
        added.map((stage) => ({
          roleId,
          name: stage.name,
          kind: stage.kind,
          position: stage.position,
        })),
      );
    }

    return listRoleStageSummaries({ roleId, database: transaction });
  });
}
