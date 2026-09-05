import { and, eq } from "drizzle-orm";
import type { PipelineStatus } from "@/lib/enums/pipelines";
import { PipelineNotFoundError } from "@/lib/errors/pipelines";
import { db, type DbOrTransaction } from "@/server/db/client";
import { pipeline } from "@/server/db/schema";
import type { Pipeline } from "@/server/db/types";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UpdatePipelineServiceInput = {
  organizationId: string;
  actorUserId: string;
  pipelineId: string;
  name: string;
  description: string | null;
  status: PipelineStatus;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Rename a pipeline, rewrite its description, or open and close it. */
export async function updatePipeline({
  organizationId,
  actorUserId,
  pipelineId,
  name,
  description,
  status,
  database = db,
}: UpdatePipelineServiceInput): Promise<Pipeline> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const [updated] = await database
    .update(pipeline)
    .set({ name, description, status })
    .where(
      and(
        eq(pipeline.id, pipelineId),
        eq(pipeline.organizationId, organizationId),
      ),
    )
    .returning();
  if (!updated) throw new PipelineNotFoundError();

  return updated;
}
