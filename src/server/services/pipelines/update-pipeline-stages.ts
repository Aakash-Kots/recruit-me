import { and, eq, inArray } from "drizzle-orm";
import {
  PipelineNotFoundError,
  PipelineStageHasLeadsError,
  PipelineStageNotFoundError,
  PipelineStageRequiredError,
} from "@/lib/errors/pipelines";
import { repositionStages } from "@/lib/helpers/pipelines/reposition-stages";
import type { PipelineStageEdit, StageReassignment } from "@/lib/schemas";
import type { PipelineStageSummary } from "@/lib/types/pipelines";
import { db, type DbOrTransaction } from "@/server/db/client";
import { lead, leadStageTransition, pipelineStage } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import {
  findPipelineForOrganization,
  listPipelineStageSummaries,
} from "@/server/services/pipelines/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UpdatePipelineStagesServiceInput = {
  organizationId: string;
  actorUserId: string;
  pipelineId: string;
  stages: PipelineStageEdit[];
  reassignments: StageReassignment[];
  database?: DbOrTransaction;
};

type MoveLeadsOutOfDeletedStagesInput = {
  actorUserId: string;
  pipelineId: string;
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
  pipelineId,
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
        eq(lead.pipelineId, pipelineId),
        inArray(lead.currentStageId, deletedIds),
      ),
    );

  for (const entry of stranded) {
    const reassignment = reassignments.find(
      (candidate) =>
        candidate.fromStageId === entry.currentStageId &&
        keptIds.has(candidate.toStageId),
    );
    if (!reassignment) throw new PipelineStageHasLeadsError();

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

/** Rewrite a pipeline's whole stage list: adds, renames, reorders and deletes. */
export async function updatePipelineStages({
  organizationId,
  actorUserId,
  pipelineId,
  stages,
  reassignments,
  database = db,
}: UpdatePipelineStagesServiceInput): Promise<PipelineStageSummary[]> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });
  if (stages.length === 0) throw new PipelineStageRequiredError();

  return database.transaction(async (transaction) => {
    const row = await findPipelineForOrganization({
      organizationId,
      pipelineId,
      database: transaction,
    });
    if (!row) throw new PipelineNotFoundError();

    const existing = await listPipelineStageSummaries({
      pipelineId,
      database: transaction,
    });
    const existingIds = new Set(existing.map((stage) => stage.id));

    const keptIds = new Set(
      stages.flatMap((stage) => (stage.id === null ? [] : [stage.id])),
    );
    for (const keptId of keptIds) {
      if (!existingIds.has(keptId)) throw new PipelineStageNotFoundError();
    }

    const deletedIds = existing
      .map((stage) => stage.id)
      .filter((stageId) => !keptIds.has(stageId));

    await moveLeadsOutOfDeletedStages({
      actorUserId,
      pipelineId,
      deletedIds,
      keptIds,
      reassignments,
      transaction,
    });

    if (deletedIds.length > 0) {
      await transaction
        .delete(pipelineStage)
        .where(inArray(pipelineStage.id, deletedIds));
    }

    const positioned = repositionStages(stages);

    // Two phases because (pipelineId, position) is unique: parking the kept
    // rows on negative positions first means a reorder never collides midway.
    for (const stage of positioned) {
      if (stage.id === null) continue;
      await transaction
        .update(pipelineStage)
        .set({ position: -stage.position })
        .where(eq(pipelineStage.id, stage.id));
    }
    for (const stage of positioned) {
      if (stage.id === null) continue;
      await transaction
        .update(pipelineStage)
        .set({ name: stage.name, kind: stage.kind, position: stage.position })
        .where(eq(pipelineStage.id, stage.id));
    }

    const added = positioned.filter((stage) => stage.id === null);
    if (added.length > 0) {
      await transaction.insert(pipelineStage).values(
        added.map((stage) => ({
          pipelineId,
          name: stage.name,
          kind: stage.kind,
          position: stage.position,
        })),
      );
    }

    return listPipelineStageSummaries({ pipelineId, database: transaction });
  });
}
