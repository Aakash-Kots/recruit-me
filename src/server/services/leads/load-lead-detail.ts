import { desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { LeadNotFoundError } from "@/lib/errors/leads";
import { buildLeadTimeline } from "@/lib/helpers/leads/build-lead-timeline";
import { toLeadSource } from "@/lib/helpers/leads/to-lead-source";
import { toLeadStatus } from "@/lib/helpers/leads/to-lead-status";
import type { LeadDetail, LeadNoteView } from "@/lib/types/leads";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessment, lead, leadNote, role, user } from "@/server/db/schema";
import { readAssessmentSummaries } from "@/server/services/assessments/helpers";
import { readLeadCandidateSummaries } from "@/server/services/leads/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { loadCandidateEvidence } from "@/server/services/search/load-candidate-evidence";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadLeadDetailInput = {
  organizationId: string;
  actorUserId: string;
  leadId: string;
  database?: DbOrTransaction;
};

type ReadLeadNotesInput = {
  leadId: string;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Every note on one lead, newest first, with its author resolved. */
async function readLeadNotes({
  leadId,
  database,
}: ReadLeadNotesInput): Promise<LeadNoteView[]> {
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
  database = dbRead,
}: LoadLeadDetailInput): Promise<LeadDetail> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const owner = alias(user, "owner");
  const creator = alias(user, "creator");
  const [row] = await database
    .select({
      leadId: lead.id,
      organizationId: lead.organizationId,
      candidateProfileId: lead.candidateProfileId,
      roleId: lead.roleId,
      roleName: role.name,
      status: lead.status,
      source: lead.source,
      ownerName: owner.name,
      createdByName: creator.name,
      createdAt: lead.createdAt,
      updatedAt: lead.updatedAt,
    })
    .from(lead)
    .innerJoin(role, eq(role.id, lead.roleId))
    .leftJoin(owner, eq(owner.id, lead.ownerUserId))
    .leftJoin(creator, eq(creator.id, lead.createdByUserId))
    .where(eq(lead.id, leadId))
    .limit(1);
  if (!row || row.organizationId !== organizationId) {
    throw new LeadNotFoundError();
  }

  const [candidates, evidence, notes, assessmentRows] = await Promise.all([
    readLeadCandidateSummaries({
      candidateProfileIds: [row.candidateProfileId],
      database,
    }),
    loadCandidateEvidence({
      candidateProfileId: row.candidateProfileId,
      database,
    }),
    readLeadNotes({ leadId, database }),
    database.select().from(assessment).where(eq(assessment.leadId, leadId)),
  ]);

  const candidate = candidates[0];
  if (!candidate) throw new LeadNotFoundError();

  const status = toLeadStatus(row.status);
  const assessments = await readAssessmentSummaries({
    rows: assessmentRows,
    database,
  });

  return {
    lead: {
      leadId: row.leadId,
      roleId: row.roleId,
      roleName: row.roleName,
      status,
      source: toLeadSource(row.source),
      ownerName: row.ownerName,
      createdAt: row.createdAt,
    },
    candidate,
    ...evidence,
    timeline: buildLeadTimeline({
      lead: {
        leadId: row.leadId,
        status,
        createdByName: row.createdByName,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      },
      assessments,
    }),
    notes,
  };
}
