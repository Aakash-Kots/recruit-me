import { asc, eq } from "drizzle-orm";
import { LeadSource, LeadStatus } from "@/lib/enums/leads";
import { RoleStatus } from "@/lib/enums/roles";
import {
  LeadAlreadyInRoleError,
  LeadCandidateNotSearchableError,
  LeadWriteError,
} from "@/lib/errors/leads";
import {
  RoleClosedError,
  RoleNotFoundError,
  RoleStageRequiredError,
} from "@/lib/errors/roles";
import type { CandidateLeadSummary } from "@/lib/types/leads";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  candidateProfile,
  lead,
  leadStageTransition,
  roleStage,
} from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { isUniqueViolation } from "@/server/services/organizations/helpers";
import { findRoleForOrganization } from "@/server/services/roles/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateLeadInput = {
  organizationId: string;
  actorUserId: string;
  roleId: string;
  candidateProfileId: string;
  source: LeadSource;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Put a candidate into a role's first stage as a new lead. */
export async function createLead({
  organizationId,
  actorUserId,
  roleId,
  candidateProfileId,
  source,
  database = db,
}: CreateLeadInput): Promise<CandidateLeadSummary> {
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

      const [firstStage] = await transaction
        .select({ id: roleStage.id, name: roleStage.name })
        .from(roleStage)
        .where(eq(roleStage.roleId, roleId))
        .orderBy(asc(roleStage.position))
        .limit(1);
      if (!firstStage) throw new RoleStageRequiredError();

      const [candidate] = await transaction
        .select({ isSearchable: candidateProfile.isSearchable })
        .from(candidateProfile)
        .where(eq(candidateProfile.id, candidateProfileId))
        .limit(1);
      // Same gate as search: nobody is put in front of a business without
      // having opted into being found.
      if (!candidate?.isSearchable) {
        throw new LeadCandidateNotSearchableError();
      }

      const [created] = await transaction
        .insert(lead)
        .values({
          organizationId,
          roleId,
          candidateProfileId,
          currentStageId: firstStage.id,
          source,
          ownerUserId: actorUserId,
          createdByUserId: actorUserId,
        })
        .returning();
      if (!created) throw new LeadWriteError();

      await transaction.insert(leadStageTransition).values({
        leadId: created.id,
        fromStageId: null,
        toStageId: firstStage.id,
        leadStatus: LeadStatus.Active,
        movedByUserId: actorUserId,
      });

      return {
        leadId: created.id,
        candidateProfileId,
        roleId,
        roleName: row.name,
        stageName: firstStage.name,
        status: LeadStatus.Active,
      };
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new LeadAlreadyInRoleError();
    throw error;
  }
}
