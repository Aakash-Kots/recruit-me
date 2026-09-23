import { DEFAULT_PIPELINE_STAGES } from "@/lib/constants/pipelines";
import type { PipelineRole } from "@/lib/enums/pipelines";
import { PipelineWriteError } from "@/lib/errors/pipelines";
import { repositionStages } from "@/lib/helpers/pipelines/reposition-stages";
import { db, type DbOrTransaction } from "@/server/db/client";
import { pipeline, pipelineStage } from "@/server/db/schema";
import type { Pipeline } from "@/server/db/types";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreatePipelineServiceInput = {
  organizationId: string;
  actorUserId: string;
  name: string;
  description: string | null;
  role: PipelineRole;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Open a pipeline in a workspace, already carrying the default stages. */
export async function createPipeline({
  organizationId,
  actorUserId,
  name,
  description,
  role,
  database = db,
}: CreatePipelineServiceInput): Promise<Pipeline> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  return database.transaction(async (transaction) => {
    const [created] = await transaction
      .insert(pipeline)
      .values({
        organizationId,
        name,
        description,
        role,
        createdByUserId: actorUserId,
      })
      .returning();
    if (!created) throw new PipelineWriteError();

    await transaction.insert(pipelineStage).values(
      repositionStages([...DEFAULT_PIPELINE_STAGES]).map((stage) => ({
        pipelineId: created.id,
        name: stage.name,
        kind: stage.kind,
        position: stage.position,
      })),
    );

    return created;
  });
}
