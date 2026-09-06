import { desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { IntegrationProvider } from "@/lib/enums/integrations";
import { LeadNotFoundError } from "@/lib/errors/leads";
import { buildLeadTimeline } from "@/lib/helpers/leads/build-lead-timeline";
import { computeDaysInStage } from "@/lib/helpers/leads/compute-days-in-stage";
import { toLeadSource } from "@/lib/helpers/leads/to-lead-source";
import { toLeadStatus } from "@/lib/helpers/leads/to-lead-status";
import { toPipelineStageKind } from "@/lib/helpers/pipelines/to-pipeline-stage-kind";
import { toSearchTerminalRepository } from "@/lib/helpers/search/to-search-terminal-repository";
import { toSearchTerminalVerdict } from "@/lib/helpers/search/to-search-terminal-verdict";
import type {
  LeadDetail,
  LeadNoteView,
  LeadTransitionRow,
} from "@/lib/types/leads";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  lead,
  leadNote,
  leadStageTransition,
  pipeline,
  pipelineStage,
  user,
} from "@/server/db/schema";
import { readLeadCallViews } from "@/server/services/calls/helpers";
import { listBookingInvites } from "@/server/services/calls/list-booking-invites";
import { listCallLinks } from "@/server/services/calls/list-call-links";
import {
  findLatestTransitionsByLeadId,
  readLeadCandidateSummaries,
} from "@/server/services/leads/helpers";
import { readIntegrationStatus } from "@/server/services/integrations/read-integration-status";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { listOrganizationMembers } from "@/server/services/organizations/list-organization-members";
import { listPipelineStageSummaries } from "@/server/services/pipelines/helpers";
import { readAdjudicatedClaimVerdicts } from "@/server/services/search/helpers";
import { loadCandidateActivity } from "@/server/services/search/load-candidate-activity";
import { loadCandidateRepositories } from "@/server/services/search/load-candidate-repositories";
import { resolveCitedEvidence } from "@/server/services/search/resolve-cited-evidence";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadLeadDetailInput = {
  organizationId: string;
  actorUserId: string;
  leadId: string;
  /** Passed in rather than read, so a page renders the same twice. */
  now: Date;
  database?: DbOrTransaction;
};

type ReadLeadHistoryInput = {
  leadId: string;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Both stage sides are left-joined through aliases, because either can point at
// a stage that has since been deleted and the history must survive that.
/** Every move and outcome on one lead, with both stage names resolved. */
async function readLeadTransitions({
  leadId,
  database,
}: ReadLeadHistoryInput): Promise<LeadTransitionRow[]> {
  const fromStage = alias(pipelineStage, "from_stage");
  const toStage = alias(pipelineStage, "to_stage");

  const rows = await database
    .select({
      id: leadStageTransition.id,
      fromStageName: fromStage.name,
      toStageName: toStage.name,
      leadStatus: leadStageTransition.leadStatus,
      movedByName: user.name,
      movedAt: leadStageTransition.movedAt,
    })
    .from(leadStageTransition)
    .leftJoin(fromStage, eq(fromStage.id, leadStageTransition.fromStageId))
    .leftJoin(toStage, eq(toStage.id, leadStageTransition.toStageId))
    .leftJoin(user, eq(user.id, leadStageTransition.movedByUserId))
    .where(eq(leadStageTransition.leadId, leadId));

  return rows.map((row) => ({
    ...row,
    leadStatus: toLeadStatus(row.leadStatus),
  }));
}

/** Every note on one lead, newest first, with its author resolved. */
async function readLeadNotes({
  leadId,
  database,
}: ReadLeadHistoryInput): Promise<LeadNoteView[]> {
  return database
    .select({
      id: leadNote.id,
      body: leadNote.body,
      authorUserId: leadNote.authorUserId,
      authorName: user.name,
      createdAt: leadNote.createdAt,
      updatedAt: leadNote.updatedAt,
    })
    .from(leadNote)
    .leftJoin(user, eq(user.id, leadNote.authorUserId))
    .where(eq(leadNote.leadId, leadId))
    .orderBy(desc(leadNote.createdAt));
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Everything here is read back rather than recomputed: the verdicts and
// repositories are the ones search already produced, so opening a lead costs
// no model call and no reranker.
/** One lead with its candidate, its evidence, its history and its notes. */
export async function loadLeadDetail({
  organizationId,
  actorUserId,
  leadId,
  now,
  database = dbRead,
}: LoadLeadDetailInput): Promise<LeadDetail> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const [row] = await database
    .select({
      leadId: lead.id,
      organizationId: lead.organizationId,
      candidateProfileId: lead.candidateProfileId,
      pipelineId: lead.pipelineId,
      pipelineName: pipeline.name,
      status: lead.status,
      source: lead.source,
      stageId: pipelineStage.id,
      stageName: pipelineStage.name,
      stageKind: pipelineStage.kind,
      stagePosition: pipelineStage.position,
      ownerName: user.name,
      createdAt: lead.createdAt,
    })
    .from(lead)
    .innerJoin(pipeline, eq(pipeline.id, lead.pipelineId))
    .innerJoin(pipelineStage, eq(pipelineStage.id, lead.currentStageId))
    .leftJoin(user, eq(user.id, lead.ownerUserId))
    .where(eq(lead.id, leadId))
    .limit(1);
  if (!row || row.organizationId !== organizationId) {
    throw new LeadNotFoundError();
  }

  const candidateProfileIds = [row.candidateProfileId];
  const [
    candidates,
    stages,
    verdicts,
    activity,
    transitions,
    notes,
    movedAt,
    calls,
    callLinks,
    members,
    schedulingStatus,
    bookingInvites,
  ] = await Promise.all([
    readLeadCandidateSummaries({ candidateProfileIds, database }),
    listPipelineStageSummaries({ pipelineId: row.pipelineId, database }),
    readAdjudicatedClaimVerdicts({ candidateProfileIds, database }),
    loadCandidateActivity({ candidateProfileIds }),
    readLeadTransitions({ leadId, database }),
    readLeadNotes({ leadId, database }),
    findLatestTransitionsByLeadId({ leadIds: [leadId], database }),
    readLeadCallViews({ leadId, database }),
    listCallLinks({ organizationId, actorUserId, database }),
    listOrganizationMembers({ organizationId, actorUserId, database }),
    readIntegrationStatus({
      organizationId,
      actorUserId,
      provider: IntegrationProvider.CalCom,
      database,
    }),
    listBookingInvites({ organizationId, actorUserId, leadId, database }),
  ]);

  const candidate = candidates[0];
  if (!candidate) throw new LeadNotFoundError();

  const [citedEvidence, repositories] = await Promise.all([
    resolveCitedEvidence({
      githubRepositoryIds: verdicts.flatMap(
        (verdict) => verdict.citedRepositoryIds,
      ),
      githubCommitIds: verdicts.flatMap((verdict) => verdict.citedCommitIds),
    }),
    loadCandidateRepositories({
      candidateProfileIds,
      githubRepositoryIds: [
        ...new Set(activity.map((window) => window.githubRepositoryId)),
      ],
      // Nothing on a lead page was matched by a query, so the card renders the
      // candidate's repositories plainly rather than query-first.
      matchedGithubRepositoryIds: [],
    }),
  ]);

  return {
    lead: {
      leadId: row.leadId,
      pipelineId: row.pipelineId,
      pipelineName: row.pipelineName,
      status: toLeadStatus(row.status),
      source: toLeadSource(row.source),
      currentStage: {
        id: row.stageId,
        name: row.stageName,
        kind: toPipelineStageKind(row.stageKind),
        position: row.stagePosition,
      },
      ownerName: row.ownerName,
      daysInStage: computeDaysInStage({
        enteredAt: movedAt.get(leadId) ?? row.createdAt,
        now,
      }),
      createdAt: row.createdAt,
    },
    candidate,
    stages,
    verdicts: verdicts.map(toSearchTerminalVerdict),
    repositories: repositories.map(toSearchTerminalRepository),
    citedEvidence: [...citedEvidence.values()],
    timeline: buildLeadTimeline({ transitions, calls, now }),
    notes,
    callLinks,
    members,
    schedulingStatus,
    bookingInvites,
  };
}
