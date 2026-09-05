import { count, eq } from "drizzle-orm";
import { LeadStatus } from "@/lib/enums/leads";
import { PipelineNotFoundError } from "@/lib/errors/pipelines";
import type { PipelineSettings } from "@/lib/types/pipelines";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { lead } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import {
  findPipelineForOrganization,
  listPipelineStageSummaries,
  toPipelineSummary,
} from "@/server/services/pipelines/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadPipelineSettingsInput = {
  organizationId: string;
  actorUserId: string;
  pipelineId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** One pipeline and its stages, with what deleting each stage would displace. */
export async function loadPipelineSettings({
  organizationId,
  actorUserId,
  pipelineId,
  database = dbRead,
}: LoadPipelineSettingsInput): Promise<PipelineSettings> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const row = await findPipelineForOrganization({
    organizationId,
    pipelineId,
    database,
  });
  if (!row) throw new PipelineNotFoundError();

  // Grouped by stage and status at once: the editor needs the per-stage total
  // across every status, and the header needs the active total.
  const [stages, leadCounts] = await Promise.all([
    listPipelineStageSummaries({ pipelineId, database }),
    database
      .select({
        stageId: lead.currentStageId,
        status: lead.status,
        total: count(),
      })
      .from(lead)
      .where(eq(lead.pipelineId, pipelineId))
      .groupBy(lead.currentStageId, lead.status),
  ]);

  const leadCountByStage = leadCounts.reduce(
    (totals, entry) =>
      totals.set(entry.stageId, (totals.get(entry.stageId) ?? 0) + entry.total),
    new Map<string, number>(),
  );
  const activeLeadCount = leadCounts
    .filter((entry) => entry.status === LeadStatus.Active)
    .reduce((total, entry) => total + entry.total, 0);

  return {
    pipeline: toPipelineSummary({
      row,
      stageCount: stages.length,
      activeLeadCount,
    }),
    stages: stages.map((stage) => ({
      ...stage,
      leadCount: leadCountByStage.get(stage.id) ?? 0,
    })),
  };
}
