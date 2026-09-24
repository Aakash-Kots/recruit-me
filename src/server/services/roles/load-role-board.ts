import { and, eq } from "drizzle-orm";
import { SEARCH_CANDIDATE_CARD_LANGUAGE_LIMIT } from "@/lib/constants/search-terminal";
import { LeadStatus } from "@/lib/enums/leads";
import { RoleNotFoundError } from "@/lib/errors/roles";
import { computeDaysInStage } from "@/lib/helpers/leads/compute-days-in-stage";
import { rankLanguagesByFrequency } from "@/lib/helpers/search/rank-languages-by-frequency";
import type { BoardLead, LeadCandidateSummary } from "@/lib/types/leads";
import type { RoleBoard } from "@/lib/types/roles";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { lead } from "@/server/db/schema";
import {
  findLatestTransitionsByLeadId,
  readLeadCandidateSummaries,
} from "@/server/services/leads/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import {
  findRoleForOrganization,
  listRoleStageSummaries,
  toRoleSummary,
} from "@/server/services/roles/helpers";
import { loadCandidateActivity } from "@/server/services/search/load-candidate-activity";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadRoleBoardInput = {
  organizationId: string;
  actorUserId: string;
  roleId: string;
  /** Passed in rather than read, so a board renders the same twice. */
  now: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** One role's stages with the active leads standing in each of them. */
export async function loadRoleBoard({
  organizationId,
  actorUserId,
  roleId,
  now,
  database = dbRead,
}: LoadRoleBoardInput): Promise<RoleBoard> {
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

  const [stages, leadRows] = await Promise.all([
    listRoleStageSummaries({ roleId, database }),
    database
      .select({
        leadId: lead.id,
        candidateProfileId: lead.candidateProfileId,
        currentStageId: lead.currentStageId,
        createdAt: lead.createdAt,
      })
      .from(lead)
      .where(
        and(
          eq(lead.roleId, roleId),
          eq(lead.status, LeadStatus.Active),
        ),
      ),
  ]);

  const candidateProfileIds = leadRows.map((entry) => entry.candidateProfileId);
  const [candidates, movedAtByLeadId, activity] = await Promise.all([
    readLeadCandidateSummaries({ candidateProfileIds, database }),
    findLatestTransitionsByLeadId({
      leadIds: leadRows.map((entry) => entry.leadId),
      database,
    }),
    loadCandidateActivity({ candidateProfileIds }),
  ]);

  const candidateById = new Map<string, LeadCandidateSummary>(
    candidates.map((candidate) => [candidate.candidateProfileId, candidate]),
  );
  const languageListsByCandidate = activity.reduce(
    (lists, window) =>
      lists.set(window.candidateProfileId, [
        ...(lists.get(window.candidateProfileId) ?? []),
        window.languages,
      ]),
    new Map<string, string[][]>(),
  );

  const boardLeads = leadRows.flatMap((entry): BoardLead[] => {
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
        daysInStage: computeDaysInStage({
          enteredAt: movedAtByLeadId.get(entry.leadId) ?? entry.createdAt,
          now,
        }),
      },
    ];
  });

  const leadsByStage = leadRows.reduce(
    (byStage, entry) =>
      byStage.set(entry.leadId, entry.currentStageId),
    new Map<string, string>(),
  );

  return {
    role: toRoleSummary({
      row,
      stageCount: stages.length,
      activeLeadCount: boardLeads.length,
    }),
    stages: stages.map((stage) => ({
      ...stage,
      // Longest-waiting first, because a board is read to find who is stuck.
      leads: boardLeads
        .filter((entry) => leadsByStage.get(entry.leadId) === stage.id)
        .sort((left, right) => right.daysInStage - left.daysInStage),
    })),
  };
}
