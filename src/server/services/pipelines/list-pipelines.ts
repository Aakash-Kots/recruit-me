import { and, count, desc, eq } from "drizzle-orm";
import { LeadStatus } from "@/lib/enums/leads";
import type { PipelineSummary } from "@/lib/types/pipelines";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { lead, pipeline, pipelineStage } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { toPipelineSummary } from "@/server/services/pipelines/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListPipelinesInput = {
  organizationId: string;
  actorUserId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Every pipeline in a workspace, newest first, with the counts the list shows. */
export async function listPipelines({
  organizationId,
  actorUserId,
  database = dbRead,
}: ListPipelinesInput): Promise<PipelineSummary[]> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const rows = await database
    .select()
    .from(pipeline)
    .where(eq(pipeline.organizationId, organizationId))
    .orderBy(desc(pipeline.createdAt));
  if (rows.length === 0) return [];

  // Grouped counts rather than a count per pipeline: the list is unbounded, so
  // one query each keeps it at three round trips however many pipelines exist.
  const [stageCounts, leadCounts] = await Promise.all([
    database
      .select({ pipelineId: pipelineStage.pipelineId, total: count() })
      .from(pipelineStage)
      .innerJoin(pipeline, eq(pipeline.id, pipelineStage.pipelineId))
      .where(eq(pipeline.organizationId, organizationId))
      .groupBy(pipelineStage.pipelineId),
    database
      .select({ pipelineId: lead.pipelineId, total: count() })
      .from(lead)
      .where(
        and(
          eq(lead.organizationId, organizationId),
          eq(lead.status, LeadStatus.Active),
        ),
      )
      .groupBy(lead.pipelineId),
  ]);

  const stageCountByPipeline = new Map(
    stageCounts.map((row) => [row.pipelineId, row.total]),
  );
  const leadCountByPipeline = new Map(
    leadCounts.map((row) => [row.pipelineId, row.total]),
  );

  return rows.map((row) =>
    toPipelineSummary({
      row,
      stageCount: stageCountByPipeline.get(row.id) ?? 0,
      activeLeadCount: leadCountByPipeline.get(row.id) ?? 0,
    }),
  );
}
