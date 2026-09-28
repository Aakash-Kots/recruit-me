import { and, countDistinct, eq } from "drizzle-orm";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { candidateProfile, roleCandidate, user } from "@/server/db/schema";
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
/** How many distinct people a workspace holds at least one active role candidate on. */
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
    .select({ total: countDistinct(roleCandidate.candidateProfileId) })
    .from(roleCandidate)
    .innerJoin(candidateProfile, eq(candidateProfile.id, roleCandidate.candidateProfileId))
    .innerJoin(user, eq(user.id, candidateProfile.userId))
    .where(
      and(
        eq(roleCandidate.organizationId, organizationId),
        eq(roleCandidate.status, RoleCandidateStatus.Active),
      ),
    );

  return row?.total ?? 0;
}
