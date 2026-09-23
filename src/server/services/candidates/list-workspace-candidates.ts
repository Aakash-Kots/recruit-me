import { and, asc, desc, eq, gt, inArray } from "drizzle-orm";
import { CallStatus } from "@/lib/enums/calls";
import { toCallKind } from "@/lib/helpers/calls/to-call-kind";
import { toLeadStatus } from "@/lib/helpers/leads/to-lead-status";
import type {
  WorkspaceCandidate,
  WorkspaceCandidateCall,
} from "@/lib/types/candidates";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  call,
  lead,
  pipeline,
  pipelineStage,
} from "@/server/db/schema";
import { readAssessmentSummaries } from "@/server/services/assessments/helpers";
import { readLeadCandidateSummaries } from "@/server/services/leads/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListWorkspaceCandidatesInput = {
  organizationId: string;
  actorUserId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Every lead, closed ones included, so the list can switch scope in the browser
// without a round trip. Imported profiles with no user are left out, as on every
// lead surface. Candidates come back with the most recently touched lead first.
/** Every person a workspace holds a lead on, with their leads, latest assessment and next call. */
export async function listWorkspaceCandidates({
  organizationId,
  actorUserId,
  database = dbRead,
}: ListWorkspaceCandidatesInput): Promise<WorkspaceCandidate[]> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const leadRows = await database
    .select({
      leadId: lead.id,
      candidateProfileId: lead.candidateProfileId,
      pipelineId: lead.pipelineId,
      pipelineName: pipeline.name,
      stageId: lead.currentStageId,
      stageName: pipelineStage.name,
      status: lead.status,
      updatedAt: lead.updatedAt,
    })
    .from(lead)
    .innerJoin(pipeline, eq(pipeline.id, lead.pipelineId))
    .innerJoin(pipelineStage, eq(pipelineStage.id, lead.currentStageId))
    .where(eq(lead.organizationId, organizationId))
    .orderBy(desc(lead.updatedAt));
  if (leadRows.length === 0) return [];

  const candidateProfileIds = [...new Set(leadRows.map((row) => row.candidateProfileId))];
  const pipelineIds = [...new Set(leadRows.map((row) => row.pipelineId))];

  const [stageRows, candidates, assessmentRows, callRows] = await Promise.all([
    database
      .select({ id: pipelineStage.id, pipelineId: pipelineStage.pipelineId })
      .from(pipelineStage)
      .where(inArray(pipelineStage.pipelineId, pipelineIds))
      .orderBy(asc(pipelineStage.position)),
    readLeadCandidateSummaries({ candidateProfileIds, database }),
    database
      .selectDistinctOn([assessment.candidateProfileId])
      .from(assessment)
      .where(
        and(
          eq(assessment.organizationId, organizationId),
          inArray(assessment.candidateProfileId, candidateProfileIds),
        ),
      )
      .orderBy(assessment.candidateProfileId, desc(assessment.updatedAt)),
    database
      .selectDistinctOn([lead.candidateProfileId], {
        callId: call.id,
        leadId: call.leadId,
        candidateProfileId: lead.candidateProfileId,
        kind: call.kind,
        scheduledAt: call.scheduledAt,
      })
      .from(call)
      .innerJoin(lead, eq(lead.id, call.leadId))
      .where(
        and(
          eq(call.organizationId, organizationId),
          eq(call.status, CallStatus.Scheduled),
          gt(call.scheduledAt, new Date()),
        ),
      )
      .orderBy(lead.candidateProfileId, asc(call.scheduledAt)),
  ]);
  const assessmentSummaries = await readAssessmentSummaries({
    rows: assessmentRows,
    database,
  });

  const stagesByPipelineId = Map.groupBy(stageRows, (row) => row.pipelineId);
  const leadRowsByCandidateId = Map.groupBy(leadRows, (row) => row.candidateProfileId);
  const candidateById = new Map(
    candidates.map((candidate) => [candidate.candidateProfileId, candidate] as const),
  );
  // Summaries come back in row order, so each pairs with the row it was read from.
  const assessmentByCandidateId = new Map(
    assessmentRows.flatMap((row, index) => {
      const summary = assessmentSummaries[index];
      return summary === undefined ? [] : [[row.candidateProfileId, summary] as const];
    }),
  );
  const callByCandidateId = new Map(
    callRows.map((row) => {
      const nextCall: WorkspaceCandidateCall = {
        callId: row.callId,
        leadId: row.leadId,
        kind: toCallKind(row.kind),
        scheduledAt: row.scheduledAt,
      };
      return [row.candidateProfileId, nextCall] as const;
    }),
  );

  return candidateProfileIds.flatMap((candidateProfileId) => {
    const candidate = candidateById.get(candidateProfileId);
    if (candidate === undefined) return [];

    const leads = (leadRowsByCandidateId.get(candidateProfileId) ?? []).map((row) => {
      const stageIds = (stagesByPipelineId.get(row.pipelineId) ?? []).map((stage) => stage.id);
      return {
        leadId: row.leadId,
        pipelineId: row.pipelineId,
        pipelineName: row.pipelineName,
        stageName: row.stageName,
        stageIndex: stageIds.indexOf(row.stageId) + 1,
        stageCount: stageIds.length,
        status: toLeadStatus(row.status),
        updatedAt: row.updatedAt,
      };
    });

    return [
      {
        candidate,
        leads,
        latestAssessment: assessmentByCandidateId.get(candidateProfileId) ?? null,
        nextCall: callByCandidateId.get(candidateProfileId) ?? null,
      },
    ];
  });
}
