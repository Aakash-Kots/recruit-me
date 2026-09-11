import { eq } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import { LeadNotFoundError } from "@/lib/errors/leads";
import {
  BriefNotActiveError,
  BriefNotFoundError,
} from "@/lib/errors/assessments";
import type { AssessmentSummary } from "@/lib/types/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessment, assessmentBrief } from "@/server/db/schema";
import { lockBriefForOrganization } from "@/server/services/assessment-briefs/helpers";
import { readAssessmentSummaries } from "@/server/services/assessments/helpers";
import { findLeadForOrganization } from "@/server/services/leads/helpers";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IssueAssessmentInput = {
  organizationId: string;
  actorUserId: string;
  leadId: string;
  briefId: string;
  /** An absolute deadline chosen at issue; null lets acceptance derive it. */
  dueAt: Date | null;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The brief version is pinned here so a later edit to the brief cannot change
// what this candidate was asked to build or scored against. Stamping the brief's
// firstIssuedAt on the first issue is the PR-05 versioning trigger: from now on
// an edit copies the rubric forward under a new version rather than rewriting it.
/** Issue an active brief to a lead, creating an invited assessment. */
export async function issueAssessment({
  organizationId,
  actorUserId,
  leadId,
  briefId,
  dueAt,
  database = db,
}: IssueAssessmentInput): Promise<AssessmentSummary> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  return database.transaction(async (transaction) => {
    const leadRow = await findLeadForOrganization({
      organizationId,
      leadId,
      database: transaction,
    });
    if (!leadRow) throw new LeadNotFoundError();

    const brief = await lockBriefForOrganization({
      organizationId,
      briefId,
      database: transaction,
    });
    if (!brief) throw new BriefNotFoundError();
    if (brief.status !== AssessmentBriefStatus.Active) {
      throw new BriefNotActiveError("Only an active brief can be issued");
    }

    if (brief.firstIssuedAt === null) {
      await transaction
        .update(assessmentBrief)
        .set({ firstIssuedAt: new Date() })
        .where(eq(assessmentBrief.id, briefId));
    }

    const [created] = await transaction
      .insert(assessment)
      .values({
        organizationId,
        leadId,
        candidateProfileId: leadRow.candidateProfileId,
        briefId,
        briefVersion: brief.version,
        environment: brief.environment,
        dueAt,
        issuedByUserId: actorUserId,
      })
      .returning();
    if (!created) throw new BriefNotFoundError();

    const [summary] = await readAssessmentSummaries({
      rows: [created],
      database: transaction,
    });
    if (!summary) throw new BriefNotFoundError();
    return summary;
  });
}
