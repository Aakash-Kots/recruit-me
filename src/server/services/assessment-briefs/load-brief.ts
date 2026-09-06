import { BriefNotFoundError } from "@/lib/errors/assessments";
import type { AssessmentBriefDetail } from "@/lib/types/assessments";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  findBriefForOrganization,
  listCriteriaAtVersion,
  toAssessmentBriefSummary,
} from "@/server/services/assessment-briefs/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadBriefInput = {
  organizationId: string;
  actorUserId: string;
  briefId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Member-level, not manager-level: issuing an assessment reads a brief, and the
// page that edits one does its own role check.
/** One brief with the rubric generation its current version points at. */
export async function loadBrief({
  organizationId,
  actorUserId,
  briefId,
  database = dbRead,
}: LoadBriefInput): Promise<AssessmentBriefDetail> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const row = await findBriefForOrganization({
    organizationId,
    briefId,
    database,
  });
  if (!row) throw new BriefNotFoundError();

  const criteria = await listCriteriaAtVersion({
    briefId,
    briefVersion: row.version,
    database,
  });

  return {
    brief: toAssessmentBriefSummary({ row, criterionCount: criteria.length }),
    body: row.body,
    criteria,
  };
}
