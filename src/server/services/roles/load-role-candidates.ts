import { desc, eq, inArray } from "drizzle-orm";
import { SEARCH_CANDIDATE_CARD_LANGUAGE_LIMIT } from "@/lib/constants/search-terminal";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { LeadStatus } from "@/lib/enums/leads";
import { RoleNotFoundError } from "@/lib/errors/roles";
import { toLeadStatus } from "@/lib/helpers/leads/to-lead-status";
import { rankLanguagesByFrequency } from "@/lib/helpers/search/rank-languages-by-frequency";
import type { LeadCandidateSummary } from "@/lib/types/leads";
import type { RoleCandidate, RoleCandidates } from "@/lib/types/roles";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessment, lead } from "@/server/db/schema";
import { readAssessmentSummaries } from "@/server/services/assessments/helpers";
import { readLeadCandidateSummaries } from "@/server/services/leads/helpers";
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

// Every lead whatever its decision, so the page can switch decision tabs in the
// browser without a round trip.
// An archived role assessment only exists because it has attempts, but those
// can go with their lead, so one left with none on this role is dropped.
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

  const leadRows = await database
    .select({
      leadId: lead.id,
      candidateProfileId: lead.candidateProfileId,
      status: lead.status,
      createdAt: lead.createdAt,
      updatedAt: lead.updatedAt,
    })
    .from(lead)
    .where(eq(lead.roleId, roleId))
    .orderBy(desc(lead.createdAt));

  const leadIds = leadRows.map((entry) => entry.leadId);
  const candidateProfileIds = leadRows.map((entry) => entry.candidateProfileId);
  const [candidates, activity, roleAssessments, assessmentRows] = await Promise.all([
    readLeadCandidateSummaries({ candidateProfileIds, database }),
    loadCandidateActivity({ candidateProfileIds }),
    readRoleAssessments({
      organizationId,
      roleIds: [roleId],
      includeArchived: true,
      database,
    }),
    leadIds.length === 0
      ? Promise.resolve([])
      : database
          .select()
          .from(assessment)
          .where(inArray(assessment.leadId, leadIds))
          .orderBy(desc(assessment.updatedAt)),
  ]);
  const assessments = await readAssessmentSummaries({
    rows: assessmentRows,
    database,
  });
  const attemptedIds = new Set(assessmentRows.map((entry) => entry.roleAssessmentId));

  const candidateById = new Map<string, LeadCandidateSummary>(
    candidates.map((candidate) => [candidate.candidateProfileId, candidate]),
  );
  const assessmentsByLeadId = Map.groupBy(assessments, (entry) => entry.leadId);
  const languageListsByCandidate = activity.reduce(
    (lists, window) =>
      lists.set(window.candidateProfileId, [
        ...(lists.get(window.candidateProfileId) ?? []),
        window.languages,
      ]),
    new Map<string, string[][]>(),
  );

  const roleCandidates = leadRows.flatMap((entry): RoleCandidate[] => {
    const candidate = candidateById.get(entry.candidateProfileId);
    // A lead whose candidate row has gone is unrenderable rather than an error:
    // the cascade removes the lead too, and this only spans the race.
    if (!candidate) return [];

    return [
      {
        leadId: entry.leadId,
        candidate,
        languages: rankLanguagesByFrequency({
          languageLists: languageListsByCandidate.get(entry.candidateProfileId) ?? [],
          limit: SEARCH_CANDIDATE_CARD_LANGUAGE_LIMIT,
        }),
        status: toLeadStatus(entry.status),
        assessments: assessmentsByLeadId.get(entry.leadId) ?? [],
        createdAt: entry.createdAt,
        updatedAt: entry.updatedAt,
      },
    ];
  });

  return {
    role: toRoleSummary({
      row,
      activeLeadCount: roleCandidates.filter(
        (entry) => entry.status === LeadStatus.Active,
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
