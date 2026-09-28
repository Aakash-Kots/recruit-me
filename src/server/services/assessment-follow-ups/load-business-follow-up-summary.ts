import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import type { AssessmentFollowUpSummary } from "@/lib/types/assessment-follow-ups";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { readFollowUpSummary } from "@/server/services/assessment-follow-ups/helpers";
import { findAssessmentForOrganization } from "@/server/services/assessments/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadBusinessFollowUpSummaryInput = {
  organizationId: string;
  actorUserId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** An assessment's opened follow-up as the workspace sees it, or null when none was opened. */
export async function loadBusinessFollowUpSummary({
  organizationId,
  actorUserId,
  assessmentId,
  database = dbRead,
}: LoadBusinessFollowUpSummaryInput): Promise<AssessmentFollowUpSummary | null> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const row = await findAssessmentForOrganization({
    organizationId,
    assessmentId,
    database,
  });
  if (!row) throw new AssessmentNotFoundError();

  return readFollowUpSummary({ assessment: row, database });
}
