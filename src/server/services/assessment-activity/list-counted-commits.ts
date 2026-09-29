import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import type { RecordingCommitView } from "@/lib/types/assessment-recordings";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { readCountedCommits } from "@/server/services/assessment-activity/helpers";
import { findAssessmentForOrganization } from "@/server/services/assessments/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListCountedCommitsInput = {
  organizationId: string;
  actorUserId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** An assessment's counted candidate commits, oldest first, as the recording timeline marks them. */
export async function listCountedCommits({
  organizationId,
  actorUserId,
  assessmentId,
  database = dbRead,
}: ListCountedCommitsInput): Promise<RecordingCommitView[]> {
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

  return readCountedCommits({ assessmentId, database });
}
