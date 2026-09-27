import { and, count, desc, eq, inArray } from "drizzle-orm";
import { RESUME_CONTENT_TYPE_FORMATS } from "@/lib/constants/resume";
import type { AssessmentStatus } from "@/lib/enums/assessments";
import { CandidateNotFoundError } from "@/lib/errors/candidates";
import { orderCandidateAssessments } from "@/lib/helpers/assessments/order-candidate-assessments";
import { toLeadStatus } from "@/lib/helpers/leads/to-lead-status";
import type {
  CandidatePersonDetail,
  CandidatePersonResume,
} from "@/lib/types/candidates";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  githubAccount,
  lead,
  leadNote,
  role,
  resume,
  user,
} from "@/server/db/schema";
import { readAssessmentSummaries } from "@/server/services/assessments/helpers";
import { readLeadCandidateSummaries } from "@/server/services/leads/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { loadCandidateEvidence } from "@/server/services/search/load-candidate-evidence";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadCandidatePersonInput = {
  organizationId: string;
  actorUserId: string;
  candidateProfileId: string;
  database?: DbOrTransaction;
};

type ReadCandidateResumeInput = {
  candidateProfileId: string;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A resume whose content type is not one we render reads as absent, since the
// dialog could not open it anyway.
/** The candidate's active resume, described without its bytes or storage key. */
async function readCandidateResume({
  candidateProfileId,
  database,
}: ReadCandidateResumeInput): Promise<CandidatePersonResume | null> {
  const [row] = await database
    .select({
      contentType: resume.contentType,
      filename: resume.originalFilename,
      extractionDiagnostics: resume.extractionDiagnostics,
    })
    .from(resume)
    .where(
      and(
        eq(resume.candidateProfileId, candidateProfileId),
        eq(resume.isActive, true),
      ),
    )
    .limit(1);
  if (row === undefined) return null;

  const format = RESUME_CONTENT_TYPE_FORMATS[row.contentType];
  if (format === undefined) return null;

  return {
    format,
    pageCount: row.extractionDiagnostics?.pageCount ?? null,
    filename: row.filename,
  };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Holding a lead is what lets a workspace see a person at all, closed leads
// included; with none here the person is a 404, whether or not they exist.
/** One tracked candidate with every lead, assessment and signal this workspace holds on them. */
export async function loadCandidatePerson({
  organizationId,
  actorUserId,
  candidateProfileId,
  database = dbRead,
}: LoadCandidatePersonInput): Promise<CandidatePersonDetail> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const leadRows = await database
    .select({
      leadId: lead.id,
      roleId: lead.roleId,
      roleName: role.name,
      status: lead.status,
      ownerName: user.name,
      updatedAt: lead.updatedAt,
    })
    .from(lead)
    .innerJoin(role, eq(role.id, lead.roleId))
    .leftJoin(user, eq(user.id, lead.ownerUserId))
    .where(
      and(
        eq(lead.organizationId, organizationId),
        eq(lead.candidateProfileId, candidateProfileId),
      ),
    )
    .orderBy(desc(lead.updatedAt));
  if (leadRows.length === 0) throw new CandidateNotFoundError();

  const leadIds = leadRows.map((row) => row.leadId);
  const [
    candidates,
    noteCountRows,
    latestNoteRows,
    assessmentRows,
    githubRows,
    evidence,
    candidateResume,
  ] = await Promise.all([
    readLeadCandidateSummaries({ candidateProfileIds: [candidateProfileId], database }),
    database
      .select({ leadId: leadNote.leadId, noteCount: count() })
      .from(leadNote)
      .where(inArray(leadNote.leadId, leadIds))
      .groupBy(leadNote.leadId),
    database
      .selectDistinctOn([leadNote.leadId], {
        leadId: leadNote.leadId,
        body: leadNote.body,
        createdAt: leadNote.createdAt,
      })
      .from(leadNote)
      .where(inArray(leadNote.leadId, leadIds))
      .orderBy(leadNote.leadId, desc(leadNote.createdAt)),
    database
      .select()
      .from(assessment)
      .where(
        and(
          eq(assessment.organizationId, organizationId),
          eq(assessment.candidateProfileId, candidateProfileId),
        ),
      ),
    database
      .select({ login: githubAccount.login })
      .from(githubAccount)
      .where(eq(githubAccount.candidateProfileId, candidateProfileId))
      .limit(1),
    loadCandidateEvidence({ candidateProfileId, database }),
    readCandidateResume({ candidateProfileId, database }),
  ]);

  // Imported profiles with no user are left out here as on every lead surface.
  const candidate = candidates[0];
  if (candidate === undefined) throw new CandidateNotFoundError();

  const noteCountByLeadId = new Map(
    noteCountRows.map((row) => [row.leadId, row.noteCount] as const),
  );
  const latestNoteByLeadId = new Map(
    latestNoteRows.map(
      (row) => [row.leadId, { body: row.body, createdAt: row.createdAt }] as const,
    ),
  );
  const assessments = await readAssessmentSummaries({
    rows: assessmentRows,
    database,
  });
  // The first summary seen per lead, reading newest first, is its latest.
  const latestAssessmentStatusByLeadId = [...assessments]
    .sort((left, right) => right.updatedAt.getTime() - left.updatedAt.getTime())
    .reduce(
      (latest, entry) =>
        latest.has(entry.leadId) ? latest : latest.set(entry.leadId, entry.status),
      new Map<string, AssessmentStatus>(),
    );

  return {
    candidate,
    githubLogin: githubRows[0]?.login ?? null,
    leads: leadRows.map((row) => ({
      leadId: row.leadId,
      roleId: row.roleId,
      roleName: row.roleName,
      status: toLeadStatus(row.status),
      latestAssessmentStatus: latestAssessmentStatusByLeadId.get(row.leadId) ?? null,
      updatedAt: row.updatedAt,
      ownerName: row.ownerName,
      noteCount: noteCountByLeadId.get(row.leadId) ?? 0,
      latestNote: latestNoteByLeadId.get(row.leadId) ?? null,
    })),
    assessments: orderCandidateAssessments(assessments),
    evidence,
    resume: candidateResume,
  };
}
