import { desc, eq, inArray } from "drizzle-orm";
import { SEARCH_CANDIDATE_CARD_LANGUAGE_LIMIT } from "@/lib/constants/search-terminal";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { RoleNotFoundError } from "@/lib/errors/roles";
import { toRoleCandidateStatus } from "@/lib/helpers/role-candidates/to-role-candidate-status";
import { rankLanguagesByFrequency } from "@/lib/helpers/search/rank-languages-by-frequency";
import type { RoleCandidatePerson } from "@/lib/types/role-candidates";
import type { RoleCandidate, RoleCandidates } from "@/lib/types/roles";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessment, roleCandidate } from "@/server/db/schema";
import { readAssessmentSummaries } from "@/server/services/assessments/helpers";
import { readRoleCandidatePeople } from "@/server/services/role-candidates/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import {
  findRoleForOrganization,
  readRoleAssessments,
  toRoleSummary,
} from "@/server/services/roles/helpers";
import { loadCandidateActivity } from "@/server/services/search/load-candidate-activity";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadRoleCandidatesInput = {
  organizationId: string;
  actorUserId: string;
  roleId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Every role candidate whatever its decision, so the page can switch decision tabs in the
// browser without a round trip.
// An archived role assessment only exists because it has attempts, but those
// can go with their role candidate, so one left with none on this role is dropped.
/** One role with its assessments, every candidate it holds and the attempts sent to each. */
export async function loadRoleCandidates({
  organizationId,
  actorUserId,
  roleId,
  database = dbRead,
}: LoadRoleCandidatesInput): Promise<RoleCandidates> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const row = await findRoleForOrganization({
    organizationId,
    roleId,
    database,
  });
  if (!row) throw new RoleNotFoundError();

  const roleCandidateRows = await database
    .select({
      roleCandidateId: roleCandidate.id,
      candidateProfileId: roleCandidate.candidateProfileId,
      status: roleCandidate.status,
      createdAt: roleCandidate.createdAt,
      updatedAt: roleCandidate.updatedAt,
    })
    .from(roleCandidate)
    .where(eq(roleCandidate.roleId, roleId))
    .orderBy(desc(roleCandidate.createdAt));

  const roleCandidateIds = roleCandidateRows.map((entry) => entry.roleCandidateId);
  const candidateProfileIds = roleCandidateRows.map((entry) => entry.candidateProfileId);
  const [candidates, activity, roleAssessments, assessmentRows] = await Promise.all([
    readRoleCandidatePeople({ candidateProfileIds, database }),
    loadCandidateActivity({ candidateProfileIds }),
    readRoleAssessments({
      organizationId,
      roleIds: [roleId],
      includeArchived: true,
      database,
    }),
    roleCandidateIds.length === 0
      ? Promise.resolve([])
      : database
          .select()
          .from(assessment)
          .where(inArray(assessment.roleCandidateId, roleCandidateIds))
          .orderBy(desc(assessment.updatedAt)),
  ]);
  const assessments = await readAssessmentSummaries({
    rows: assessmentRows,
    database,
  });
  const attemptedIds = new Set(assessmentRows.map((entry) => entry.roleAssessmentId));

  const candidateById = new Map<string, RoleCandidatePerson>(
    candidates.map((candidate) => [candidate.candidateProfileId, candidate]),
  );
  const assessmentsByRoleCandidateId = Map.groupBy(assessments, (entry) => entry.roleCandidateId);
  const languageListsByCandidate = activity.reduce(
    (lists, window) =>
      lists.set(window.candidateProfileId, [
        ...(lists.get(window.candidateProfileId) ?? []),
        window.languages,
      ]),
    new Map<string, string[][]>(),
  );

  const roleCandidates = roleCandidateRows.flatMap((entry): RoleCandidate[] => {
    const candidate = candidateById.get(entry.candidateProfileId);
    // A role candidate whose candidate row has gone is unrenderable rather than an error:
    // the cascade removes the role candidate too, and this only spans the race.
    if (!candidate) return [];

    return [
      {
        roleCandidateId: entry.roleCandidateId,
        candidate,
        languages: rankLanguagesByFrequency({
          languageLists: languageListsByCandidate.get(entry.candidateProfileId) ?? [],
          limit: SEARCH_CANDIDATE_CARD_LANGUAGE_LIMIT,
        }),
        status: toRoleCandidateStatus(entry.status),
        assessments: assessmentsByRoleCandidateId.get(entry.roleCandidateId) ?? [],
        createdAt: entry.createdAt,
        updatedAt: entry.updatedAt,
      },
    ];
  });

  return {
    role: toRoleSummary({
      row,
      activeCandidateCount: roleCandidates.filter(
        (entry) => entry.status === RoleCandidateStatus.Active,
      ).length,
    }),
    roleAssessments: roleAssessments.filter(
      (entry) =>
        entry.status !== RoleAssessmentStatus.Archived ||
        attemptedIds.has(entry.id),
    ),
    candidates: roleCandidates,
  };
}
