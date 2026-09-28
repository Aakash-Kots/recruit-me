import { eq } from "drizzle-orm";
import type { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { RoleCandidateNotFoundError } from "@/lib/errors/role-candidates";
import { db, type DbOrTransaction } from "@/server/db/client";
import { roleCandidate } from "@/server/db/schema";
import { findRoleCandidateForOrganization } from "@/server/services/role-candidates/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SetRoleCandidateStatusServiceInput = {
  organizationId: string;
  actorUserId: string;
  roleCandidateId: string;
  status: RoleCandidateStatus;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Record the decision on a role candidate, or reopen it. */
export async function setRoleCandidateStatus({
  organizationId,
  actorUserId,
  roleCandidateId,
  status,
  database = db,
}: SetRoleCandidateStatusServiceInput): Promise<void> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const row = await findRoleCandidateForOrganization({ organizationId, roleCandidateId, database });
  if (!row) throw new RoleCandidateNotFoundError();
  if (row.status === status) return;

  await database.update(roleCandidate).set({ status }).where(eq(roleCandidate.id, roleCandidateId));
}
