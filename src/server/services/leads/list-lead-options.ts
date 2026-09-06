import { and, asc, eq } from "drizzle-orm";
import { LeadStatus } from "@/lib/enums/leads";
import type { LeadOption } from "@/lib/types/leads";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { candidateProfile, lead, pipeline, user } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListLeadOptionsInput = {
  organizationId: string;
  actorUserId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Active only: attaching a booking to a lead somebody already rejected or
// hired would be resurrecting a decision rather than recording a meeting.
/** Every open lead in the workspace, by candidate name, for a picker to offer. */
export async function listLeadOptions({
  organizationId,
  actorUserId,
  database = dbRead,
}: ListLeadOptionsInput): Promise<LeadOption[]> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  return database
    .select({
      leadId: lead.id,
      candidateName: user.name,
      pipelineName: pipeline.name,
    })
    .from(lead)
    .innerJoin(pipeline, eq(pipeline.id, lead.pipelineId))
    .innerJoin(
      candidateProfile,
      eq(candidateProfile.id, lead.candidateProfileId),
    )
    .innerJoin(user, eq(user.id, candidateProfile.userId))
    .where(
      and(
        eq(lead.organizationId, organizationId),
        eq(lead.status, LeadStatus.Active),
      ),
    )
    .orderBy(asc(user.name));
}
