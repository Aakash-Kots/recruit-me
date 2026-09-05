import { asc, eq } from "drizzle-orm";
import { LeadSource, LeadStatus } from "@/lib/enums/leads";
import { PipelineStatus } from "@/lib/enums/pipelines";
import {
  LeadAlreadyInPipelineError,
  LeadCandidateNotSearchableError,
  LeadWriteError,
} from "@/lib/errors/leads";
import {
  PipelineClosedError,
  PipelineNotFoundError,
  PipelineStageRequiredError,
} from "@/lib/errors/pipelines";
import type { CandidateLeadSummary } from "@/lib/types/leads";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  candidateProfile,
  lead,
  leadStageTransition,
  pipelineStage,
} from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { isUniqueViolation } from "@/server/services/organizations/helpers";
import { findPipelineForOrganization } from "@/server/services/pipelines/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateLeadInput = {
  organizationId: string;
  actorUserId: string;
  pipelineId: string;
  candidateProfileId: string;
  source: LeadSource;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Put a candidate into a pipeline's first stage as a new lead. */
export async function createLead({
  organizationId,
  actorUserId,
  pipelineId,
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
      const row = await findPipelineForOrganization({
        organizationId,
        pipelineId,
        database: transaction,
      });
      if (!row) throw new PipelineNotFoundError();
      if (row.status !== PipelineStatus.Open) throw new PipelineClosedError();

      const [firstStage] = await transaction
        .select({ id: pipelineStage.id, name: pipelineStage.name })
        .from(pipelineStage)
        .where(eq(pipelineStage.pipelineId, pipelineId))
        .orderBy(asc(pipelineStage.position))
        .limit(1);
      if (!firstStage) throw new PipelineStageRequiredError();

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
          pipelineId,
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
        pipelineId,
        pipelineName: row.name,
        stageName: firstStage.name,
        status: LeadStatus.Active,
      };
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new LeadAlreadyInPipelineError();
    throw error;
  }
}
