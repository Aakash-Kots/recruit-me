import { and, eq } from "drizzle-orm";
import { toPipelineRole } from "@/lib/helpers/pipelines/to-pipeline-role";
import { toPipelineStageKind } from "@/lib/helpers/pipelines/to-pipeline-stage-kind";
import { toPipelineStatus } from "@/lib/helpers/pipelines/to-pipeline-status";
import type {
  PipelineStageSummary,
  PipelineSummary,
} from "@/lib/types/pipelines";
import type { DbOrTransaction } from "@/server/db/client";
import { pipeline, pipelineStage } from "@/server/db/schema";
import type { Pipeline } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindPipelineForOrganizationInput = {
  organizationId: string;
  pipelineId: string;
  database: DbOrTransaction;
};

type ListPipelineStageSummariesInput = {
  pipelineId: string;
  database: DbOrTransaction;
};

type ToPipelineSummaryInput = {
  row: Pipeline;
  stageCount: number;
  activeLeadCount: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Scoped by organization rather than by id alone, so a pipeline id guessed from
// another workspace reads as missing rather than as forbidden.
/** One pipeline of a workspace, or null when the workspace has no such row. */
export async function findPipelineForOrganization({
  organizationId,
  pipelineId,
  database,
}: FindPipelineForOrganizationInput): Promise<Pipeline | null> {
  const [row] = await database
    .select()
    .from(pipeline)
    .where(
      and(
        eq(pipeline.id, pipelineId),
        eq(pipeline.organizationId, organizationId),
      ),
    )
    .limit(1);

  return row ?? null;
}

/** Every stage of one pipeline, in the order the board renders them. */
export async function listPipelineStageSummaries({
  pipelineId,
  database,
}: ListPipelineStageSummariesInput): Promise<PipelineStageSummary[]> {
  const rows = await database
    .select({
      id: pipelineStage.id,
      name: pipelineStage.name,
      kind: pipelineStage.kind,
      position: pipelineStage.position,
    })
    .from(pipelineStage)
    .where(eq(pipelineStage.pipelineId, pipelineId))
    .orderBy(pipelineStage.position);

  return rows.map((row) => ({ ...row, kind: toPipelineStageKind(row.kind) }));
}

/** Flatten a pipeline row plus its counts into the shape pages render. */
export function toPipelineSummary({
  row,
  stageCount,
  activeLeadCount,
}: ToPipelineSummaryInput): PipelineSummary {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    status: toPipelineStatus(row.status),
    role: toPipelineRole(row.role),
    stageCount,
    activeLeadCount,
    createdAt: row.createdAt,
  };
}
