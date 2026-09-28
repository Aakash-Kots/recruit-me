import { and, eq } from "drizzle-orm";
import { NotFoundError } from "@/lib/errors/common";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { roleCandidate, resume } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindCandidateResumeForOrganizationInput = {
  organizationId: string;
  actorUserId: string;
  candidateProfileId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The workspace gate for a candidate's resume: storage runs under the service-role
// key, so the role candidate join is all that stops a member signing any profile's file.
// Withdrawing from search does not hide it, as it does not hide the role candidate page.
/** The storage key of a tracked candidate's active resume, throwing if this workspace may not read it. */
export async function findCandidateResumeForOrganization({
  organizationId,
  actorUserId,
  candidateProfileId,
  database = dbRead,
}: FindCandidateResumeForOrganizationInput): Promise<string> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const [row] = await database
    .select({ storageKey: resume.storageKey })
    .from(resume)
    .innerJoin(roleCandidate, eq(roleCandidate.candidateProfileId, resume.candidateProfileId))
    .where(
      and(
        eq(resume.candidateProfileId, candidateProfileId),
        eq(resume.isActive, true),
        eq(roleCandidate.organizationId, organizationId),
      ),
    )
    .limit(1);

  if (!row) throw new NotFoundError("Resume not found");
  return row.storageKey;
}
