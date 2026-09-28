import { and, count, desc, eq, inArray } from "drizzle-orm";
import { RESUME_CONTENT_TYPE_FORMATS } from "@/lib/constants/resume";
import type { AssessmentStatus } from "@/lib/enums/assessments";
import { CandidateNotFoundError } from "@/lib/errors/candidates";
import { orderCandidateAssessments } from "@/lib/helpers/assessments/order-candidate-assessments";
import { toRoleCandidateStatus } from "@/lib/helpers/role-candidates/to-role-candidate-status";
import type {
  CandidatePersonDetail,
  CandidatePersonResume,
} from "@/lib/types/candidates";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  githubAccount,
  roleCandidate,
  roleCandidateNote,
  role,
  resume,
  user,
} from "@/server/db/schema";
import { readAssessmentSummaries } from "@/server/services/assessments/helpers";
import { readRoleCandidatePeople } from "@/server/services/role-candidates/helpers";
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

// Holding a role candidate is what lets a workspace see a person at all, closed role candidates
// included; with none here the person is a 404, whether or not they exist.
/** One tracked candidate with every role candidate, assessment and signal this workspace holds on them. */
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

  const roleCandidateRows = await database
    .select({
      roleCandidateId: roleCandidate.id,
      roleId: roleCandidate.roleId,
      roleName: role.name,
      status: roleCandidate.status,
      ownerName: user.name,
      updatedAt: roleCandidate.updatedAt,
    })
    .from(roleCandidate)
    .innerJoin(role, eq(role.id, roleCandidate.roleId))
    .leftJoin(user, eq(user.id, roleCandidate.ownerUserId))
    .where(
      and(
        eq(roleCandidate.organizationId, organizationId),
        eq(roleCandidate.candidateProfileId, candidateProfileId),
      ),
    )
    .orderBy(desc(roleCandidate.updatedAt));
  if (roleCandidateRows.length === 0) throw new CandidateNotFoundError();

  const roleCandidateIds = roleCandidateRows.map((row) => row.roleCandidateId);
  const [
    candidates,
    noteCountRows,
    latestNoteRows,
    assessmentRows,
    githubRows,
    evidence,
    candidateResume,
  ] = await Promise.all([
    readRoleCandidatePeople({ candidateProfileIds: [candidateProfileId], database }),
    database
      .select({ roleCandidateId: roleCandidateNote.roleCandidateId, noteCount: count() })
      .from(roleCandidateNote)
      .where(inArray(roleCandidateNote.roleCandidateId, roleCandidateIds))
      .groupBy(roleCandidateNote.roleCandidateId),
    database
      .selectDistinctOn([roleCandidateNote.roleCandidateId], {
        roleCandidateId: roleCandidateNote.roleCandidateId,
        body: roleCandidateNote.body,
        createdAt: roleCandidateNote.createdAt,
      })
      .from(roleCandidateNote)
      .where(inArray(roleCandidateNote.roleCandidateId, roleCandidateIds))
      .orderBy(roleCandidateNote.roleCandidateId, desc(roleCandidateNote.createdAt)),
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

  // Imported profiles with no user are left out here as on every role candidate surface.
  const candidate = candidates[0];
  if (candidate === undefined) throw new CandidateNotFoundError();

  const noteCountByRoleCandidateId = new Map(
    noteCountRows.map((row) => [row.roleCandidateId, row.noteCount] as const),
  );
  const latestNoteByRoleCandidateId = new Map(
    latestNoteRows.map(
      (row) => [row.roleCandidateId, { body: row.body, createdAt: row.createdAt }] as const,
    ),
  );
  const assessments = await readAssessmentSummaries({
    rows: assessmentRows,
    database,
  });
  // The first summary seen per role candidate, reading newest first, is its latest.
  const latestAssessmentStatusByRoleCandidateId = [...assessments]
    .sort((left, right) => right.updatedAt.getTime() - left.updatedAt.getTime())
    .reduce(
      (latest, entry) =>
        latest.has(entry.roleCandidateId) ? latest : latest.set(entry.roleCandidateId, entry.status),
      new Map<string, AssessmentStatus>(),
    );

  return {
    candidate,
    githubLogin: githubRows[0]?.login ?? null,
    roleCandidates: roleCandidateRows.map((row) => ({
      roleCandidateId: row.roleCandidateId,
      roleId: row.roleId,
      roleName: row.roleName,
      status: toRoleCandidateStatus(row.status),
      latestAssessmentStatus: latestAssessmentStatusByRoleCandidateId.get(row.roleCandidateId) ?? null,
      updatedAt: row.updatedAt,
      ownerName: row.ownerName,
      noteCount: noteCountByRoleCandidateId.get(row.roleCandidateId) ?? 0,
      latestNote: latestNoteByRoleCandidateId.get(row.roleCandidateId) ?? null,
    })),
    assessments: orderCandidateAssessments(assessments),
    evidence,
    resume: candidateResume,
  };
}
