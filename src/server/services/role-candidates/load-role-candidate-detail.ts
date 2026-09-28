import { desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { RoleCandidateNotFoundError } from "@/lib/errors/role-candidates";
import { buildRoleCandidateTimeline } from "@/lib/helpers/role-candidates/build-role-candidate-timeline";
import { toRoleCandidateSource } from "@/lib/helpers/role-candidates/to-role-candidate-source";
import { toRoleCandidateStatus } from "@/lib/helpers/role-candidates/to-role-candidate-status";
import type { RoleCandidateDetail, RoleCandidateNoteView } from "@/lib/types/role-candidates";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessment, roleCandidate, roleCandidateNote, role, user } from "@/server/db/schema";
import { readAssessmentSummaries } from "@/server/services/assessments/helpers";
import { readRoleCandidatePeople } from "@/server/services/role-candidates/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { loadCandidateEvidence } from "@/server/services/search/load-candidate-evidence";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadRoleCandidateDetailInput = {
  organizationId: string;
  actorUserId: string;
  roleCandidateId: string;
  database?: DbOrTransaction;
};

type ReadRoleCandidateNotesInput = {
  roleCandidateId: string;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Every note on one role candidate, newest first, with its author resolved. */
async function readRoleCandidateNotes({
  roleCandidateId,
  database,
}: ReadRoleCandidateNotesInput): Promise<RoleCandidateNoteView[]> {
  return database
    .select({
      id: roleCandidateNote.id,
      body: roleCandidateNote.body,
      authorUserId: roleCandidateNote.authorUserId,
      authorName: user.name,
      createdAt: roleCandidateNote.createdAt,
      updatedAt: roleCandidateNote.updatedAt,
    })
    .from(roleCandidateNote)
    .leftJoin(user, eq(user.id, roleCandidateNote.authorUserId))
    .where(eq(roleCandidateNote.roleCandidateId, roleCandidateId))
    .orderBy(desc(roleCandidateNote.createdAt));
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** One role candidate with its candidate, its evidence, its history and its notes. */
export async function loadRoleCandidateDetail({
  organizationId,
  actorUserId,
  roleCandidateId,
  database = dbRead,
}: LoadRoleCandidateDetailInput): Promise<RoleCandidateDetail> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const owner = alias(user, "owner");
  const creator = alias(user, "creator");
  const [row] = await database
    .select({
      roleCandidateId: roleCandidate.id,
      organizationId: roleCandidate.organizationId,
      candidateProfileId: roleCandidate.candidateProfileId,
      roleId: roleCandidate.roleId,
      roleName: role.name,
      status: roleCandidate.status,
      source: roleCandidate.source,
      ownerName: owner.name,
      createdByName: creator.name,
      createdAt: roleCandidate.createdAt,
      updatedAt: roleCandidate.updatedAt,
    })
    .from(roleCandidate)
    .innerJoin(role, eq(role.id, roleCandidate.roleId))
    .leftJoin(owner, eq(owner.id, roleCandidate.ownerUserId))
    .leftJoin(creator, eq(creator.id, roleCandidate.createdByUserId))
    .where(eq(roleCandidate.id, roleCandidateId))
    .limit(1);
  if (!row || row.organizationId !== organizationId) {
    throw new RoleCandidateNotFoundError();
  }

  const [candidates, evidence, notes, assessmentRows] = await Promise.all([
    readRoleCandidatePeople({
      candidateProfileIds: [row.candidateProfileId],
      database,
    }),
    loadCandidateEvidence({
      candidateProfileId: row.candidateProfileId,
      database,
    }),
    readRoleCandidateNotes({ roleCandidateId, database }),
    database.select().from(assessment).where(eq(assessment.roleCandidateId, roleCandidateId)),
  ]);

  const candidate = candidates[0];
  if (!candidate) throw new RoleCandidateNotFoundError();

  const status = toRoleCandidateStatus(row.status);
  const assessments = await readAssessmentSummaries({
    rows: assessmentRows,
    database,
  });

  return {
    roleCandidate: {
      roleCandidateId: row.roleCandidateId,
      roleId: row.roleId,
      roleName: row.roleName,
      status,
      source: toRoleCandidateSource(row.source),
      ownerName: row.ownerName,
      createdAt: row.createdAt,
    },
    candidate,
    ...evidence,
    timeline: buildRoleCandidateTimeline({
      roleCandidate: {
        roleCandidateId: row.roleCandidateId,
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
