import { and, countDistinct, eq } from "drizzle-orm";
import { LeadStatus } from "@/lib/enums/leads";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { candidateProfile, lead, user } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CountActiveCandidatesInput = {
  organizationId: string;
  actorUserId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Joined through the user exactly as the tracked list reads its people, so an
// imported profile with no account never counts towards a row that isn't shown.
/** How many distinct people a workspace holds at least one active lead on. */
export async function countActiveCandidates({
  organizationId,
  actorUserId,
  database = dbRead,
}: CountActiveCandidatesInput): Promise<number> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const [row] = await database
    .select({ total: countDistinct(lead.candidateProfileId) })
    .from(lead)
    .innerJoin(candidateProfile, eq(candidateProfile.id, lead.candidateProfileId))
    .innerJoin(user, eq(user.id, candidateProfile.userId))
    .where(
      and(
        eq(lead.organizationId, organizationId),
        eq(lead.status, LeadStatus.Active),
      ),
    );

  return row?.total ?? 0;
}
