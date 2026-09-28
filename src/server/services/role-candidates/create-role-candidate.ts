import { eq } from "drizzle-orm";
import { RoleCandidateSource, RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { RoleStatus } from "@/lib/enums/roles";
import {
  CandidateAlreadyInRoleError,
  CandidateNotSearchableError,
  RoleCandidateWriteError,
} from "@/lib/errors/role-candidates";
import { RoleClosedError, RoleNotFoundError } from "@/lib/errors/roles";
import type { CandidateRoleSummary } from "@/lib/types/role-candidates";
import { db, type DbOrTransaction } from "@/server/db/client";
import { candidateProfile, roleCandidate } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { isUniqueViolation } from "@/server/services/organizations/helpers";
import { findRoleForOrganization } from "@/server/services/roles/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateRoleCandidateInput = {
  organizationId: string;
  actorUserId: string;
  roleId: string;
  candidateProfileId: string;
  source: RoleCandidateSource;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Put a candidate into a role as a new role candidate. */
export async function createRoleCandidate({
  organizationId,
  actorUserId,
  roleId,
  candidateProfileId,
  source,
  database = db,
}: CreateRoleCandidateInput): Promise<CandidateRoleSummary> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  try {
    return await database.transaction(async (transaction) => {
      const row = await findRoleForOrganization({
        organizationId,
        roleId,
        database: transaction,
      });
      if (!row) throw new RoleNotFoundError();
      if (row.status !== RoleStatus.Open) throw new RoleClosedError();

      const [candidate] = await transaction
        .select({ isSearchable: candidateProfile.isSearchable })
        .from(candidateProfile)
        .where(eq(candidateProfile.id, candidateProfileId))
        .limit(1);
      // Same gate as search: nobody is put in front of a business without
      // having opted into being found.
      if (!candidate?.isSearchable) {
        throw new CandidateNotSearchableError();
      }

      const [created] = await transaction
        .insert(roleCandidate)
        .values({
          organizationId,
          roleId,
          candidateProfileId,
          source,
          ownerUserId: actorUserId,
          createdByUserId: actorUserId,
        })
        .returning();
      if (!created) throw new RoleCandidateWriteError();

      return {
        roleCandidateId: created.id,
        candidateProfileId,
        roleId,
        roleName: row.name,
        status: RoleCandidateStatus.Active,
      };
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new CandidateAlreadyInRoleError();
    throw error;
  }
}
