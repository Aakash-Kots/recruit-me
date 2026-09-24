import { desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { LeadNotFoundError } from "@/lib/errors/leads";
import { buildLeadTimeline } from "@/lib/helpers/leads/build-lead-timeline";
import { computeDaysInStage } from "@/lib/helpers/leads/compute-days-in-stage";
import { toLeadSource } from "@/lib/helpers/leads/to-lead-source";
import { toLeadStatus } from "@/lib/helpers/leads/to-lead-status";
import { toRoleStageKind } from "@/lib/helpers/roles/to-role-stage-kind";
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
  role,
  roleStage,
  user,
} from "@/server/db/schema";
import { readLeadCallViews } from "@/server/services/calls/helpers";
import { listCallLinks } from "@/server/services/calls/list-call-links";
import {
  findLatestTransitionsByLeadId,
  readLeadCandidateSummaries,
} from "@/server/services/leads/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { listOrganizationMembers } from "@/server/services/organizations/list-organization-members";
import { listRoleStageSummaries } from "@/server/services/roles/helpers";
import { loadCandidateEvidence } from "@/server/services/search/load-candidate-evidence";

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
  const fromStage = alias(roleStage, "from_stage");
  const toStage = alias(roleStage, "to_stage");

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
      roleId: lead.roleId,
      roleName: role.name,
      status: lead.status,
      source: lead.source,
      stageId: roleStage.id,
      stageName: roleStage.name,
      stageKind: roleStage.kind,
      stagePosition: roleStage.position,
      ownerName: user.name,
      createdAt: lead.createdAt,
    })
    .from(lead)
    .innerJoin(role, eq(role.id, lead.roleId))
    .innerJoin(roleStage, eq(roleStage.id, lead.currentStageId))
    .leftJoin(user, eq(user.id, lead.ownerUserId))
    .where(eq(lead.id, leadId))
    .limit(1);
  if (!row || row.organizationId !== organizationId) {
    throw new LeadNotFoundError();
  }

  const [
    candidates,
    stages,
    evidence,
    transitions,
    notes,
    movedAt,
    calls,
    callLinks,
    members,
  ] = await Promise.all([
    readLeadCandidateSummaries({
      candidateProfileIds: [row.candidateProfileId],
      database,
    }),
    listRoleStageSummaries({ roleId: row.roleId, database }),
    loadCandidateEvidence({
      candidateProfileId: row.candidateProfileId,
      database,
    }),
    readLeadTransitions({ leadId, database }),
    readLeadNotes({ leadId, database }),
    findLatestTransitionsByLeadId({ leadIds: [leadId], database }),
    readLeadCallViews({ leadId, database }),
    listCallLinks({ organizationId, actorUserId, database }),
    listOrganizationMembers({ organizationId, actorUserId, database }),
  ]);

  const candidate = candidates[0];
  if (!candidate) throw new LeadNotFoundError();

  return {
    lead: {
      leadId: row.leadId,
      roleId: row.roleId,
      roleName: row.roleName,
      status: toLeadStatus(row.status),
      source: toLeadSource(row.source),
      currentStage: {
        id: row.stageId,
        name: row.stageName,
        kind: toRoleStageKind(row.stageKind),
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
    ...evidence,
    timeline: buildLeadTimeline({ transitions, calls, now }),
    notes,
    callLinks,
    members,
  };
}
