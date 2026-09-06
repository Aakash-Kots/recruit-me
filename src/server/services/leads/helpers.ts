import { and, eq, inArray, max } from "drizzle-orm";
import { toCandidateDisplayName } from "@/lib/helpers/candidate-profile/to-candidate-display-name";
import type { LeadCandidateSummary } from "@/lib/types/leads";
import type { DbOrTransaction } from "@/server/db/client";
import {
  candidateProfile,
  lead,
  leadNote,
  leadStageTransition,
} from "@/server/db/schema";
import type { Lead, LeadNote } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindLeadForOrganizationInput = {
  organizationId: string;
  leadId: string;
  database: DbOrTransaction;
};

type FindLeadNoteForOrganizationInput = {
  organizationId: string;
  noteId: string;
  database: DbOrTransaction;
};

type ReadLeadCandidateSummariesInput = {
  candidateProfileIds: string[];
  database: DbOrTransaction;
};

type FindLatestTransitionsByLeadIdInput = {
  leadIds: string[];
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Filtered on the lead's own denormalized organizationId rather than through
// its pipeline, so every workspace-scoped read is one predicate on one table.
/** One lead of a workspace, or null when the workspace has no such row. */
export async function findLeadForOrganization({
  organizationId,
  leadId,
  database,
}: FindLeadForOrganizationInput): Promise<Lead | null> {
  const [row] = await database
    .select()
    .from(lead)
    .where(and(eq(lead.id, leadId), eq(lead.organizationId, organizationId)))
    .limit(1);

  return row ?? null;
}

// Joined through the lead so a note id from another workspace reads as missing,
// exactly as the lead it hangs off would.
/** One note on a lead of a workspace, or null when there is no such row. */
export async function findLeadNoteForOrganization({
  organizationId,
  noteId,
  database,
}: FindLeadNoteForOrganizationInput): Promise<LeadNote | null> {
  const [row] = await database
    .select({ note: leadNote })
    .from(leadNote)
    .innerJoin(lead, eq(lead.id, leadNote.leadId))
    .where(
      and(eq(leadNote.id, noteId), eq(lead.organizationId, organizationId)),
    )
    .limit(1);

  return row?.note ?? null;
}

/** The people behind a set of leads, as every lead surface renders them. */
export async function readLeadCandidateSummaries({
  candidateProfileIds,
  database,
}: ReadLeadCandidateSummariesInput): Promise<LeadCandidateSummary[]> {
  if (candidateProfileIds.length === 0) return [];

  const rows = await database
    .select({
      candidateProfileId: candidateProfile.id,
      displayName: candidateProfile.displayName,
      headline: candidateProfile.headline,
      location: candidateProfile.location,
      yearsExperience: candidateProfile.yearsExperience,
      isSearchable: candidateProfile.isSearchable,
    })
    .from(candidateProfile)
    .where(inArray(candidateProfile.id, candidateProfileIds));

  return rows.map((row) => ({
    candidateProfileId: row.candidateProfileId,
    name: toCandidateDisplayName(row.displayName),
    headline: row.headline,
    location: row.location,
    yearsExperience: row.yearsExperience,
    isSearchable: row.isSearchable,
  }));
}

// The latest transition is when the lead entered where it stands now, which is
// the only thing "days in stage" can be measured from.
/** When each lead last moved, keyed by lead id. */
export async function findLatestTransitionsByLeadId({
  leadIds,
  database,
}: FindLatestTransitionsByLeadIdInput): Promise<Map<string, Date>> {
  if (leadIds.length === 0) return new Map();

  const rows = await database
    .select({
      leadId: leadStageTransition.leadId,
      movedAt: max(leadStageTransition.movedAt),
    })
    .from(leadStageTransition)
    .where(inArray(leadStageTransition.leadId, leadIds))
    .groupBy(leadStageTransition.leadId);

  return new Map(
    rows.flatMap((row) => (row.movedAt === null ? [] : [[row.leadId, row.movedAt] as const])),
  );
}
