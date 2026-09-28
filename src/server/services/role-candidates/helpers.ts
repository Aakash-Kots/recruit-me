import { and, eq, inArray } from "drizzle-orm";
import type { RoleCandidatePerson } from "@/lib/types/role-candidates";
import type { DbOrTransaction } from "@/server/db/client";
import {
  candidateProfile,
  roleCandidate,
  roleCandidateNote,
  user,
} from "@/server/db/schema";
import type { RoleCandidate, RoleCandidateNote } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindRoleCandidateForOrganizationInput = {
  organizationId: string;
  roleCandidateId: string;
  database: DbOrTransaction;
};

type FindRoleCandidateNoteForOrganizationInput = {
  organizationId: string;
  noteId: string;
  database: DbOrTransaction;
};

type ReadRoleCandidatePeopleInput = {
  candidateProfileIds: string[];
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Filtered on the role candidate's own denormalized organizationId rather than through
// its role, so every workspace-scoped read is one predicate on one table.
/** One role candidate of a workspace, or null when the workspace has no such row. */
export async function findRoleCandidateForOrganization({
  organizationId,
  roleCandidateId,
  database,
}: FindRoleCandidateForOrganizationInput): Promise<RoleCandidate | null> {
  const [row] = await database
    .select()
    .from(roleCandidate)
    .where(and(eq(roleCandidate.id, roleCandidateId), eq(roleCandidate.organizationId, organizationId)))
    .limit(1);

  return row ?? null;
}

// Joined through the role candidate so a note id from another workspace reads as missing,
// exactly as the role candidate it hangs off would.
/** One note on a role candidate of a workspace, or null when there is no such row. */
export async function findRoleCandidateNoteForOrganization({
  organizationId,
  noteId,
  database,
}: FindRoleCandidateNoteForOrganizationInput): Promise<RoleCandidateNote | null> {
  const [row] = await database
    .select({ note: roleCandidateNote })
    .from(roleCandidateNote)
    .innerJoin(roleCandidate, eq(roleCandidate.id, roleCandidateNote.roleCandidateId))
    .where(
      and(eq(roleCandidateNote.id, noteId), eq(roleCandidate.organizationId, organizationId)),
    )
    .limit(1);

  return row?.note ?? null;
}

/** The people behind a set of role candidates, as every role candidate surface renders them. */
export async function readRoleCandidatePeople({
  candidateProfileIds,
  database,
}: ReadRoleCandidatePeopleInput): Promise<RoleCandidatePerson[]> {
  if (candidateProfileIds.length === 0) return [];

  return database
    .select({
      candidateProfileId: candidateProfile.id,
      userId: user.id,
      name: user.name,
      image: user.image,
      headline: candidateProfile.headline,
      location: candidateProfile.location,
      yearsExperience: candidateProfile.yearsExperience,
      isSearchable: candidateProfile.isSearchable,
    })
    .from(candidateProfile)
    .innerJoin(user, eq(user.id, candidateProfile.userId))
    .where(inArray(candidateProfile.id, candidateProfileIds));
}
