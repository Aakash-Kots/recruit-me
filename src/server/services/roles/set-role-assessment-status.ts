import { eq } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import {
  BriefNotActiveError,
  BriefNotFoundError,
} from "@/lib/errors/assessments";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentBrief } from "@/server/db/schema";
import {
  lockBriefForOrganization,
  toAssessmentBriefSummary,
} from "@/server/services/assessment-briefs/helpers";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SetBriefStatusServiceInput = {
  organizationId: string;
  actorUserId: string;
  briefId: string;
  status: AssessmentBriefStatus;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Publishing is the gate, not saving: a draft may sit half-written for days,
// and the check happens at the moment the brief becomes issuable. The template
// repository is deliberately not re-checked here — that is a GitHub round trip
// inside a status flip, and provisioning has to re-check it anyway.
/** Publish, un-publish, or archive a brief, refusing to publish an empty one. */
export async function setBriefStatus({
  organizationId,
  actorUserId,
  briefId,
  status,
  database = db,
}: SetBriefStatusServiceInput): Promise<AssessmentBriefSummary> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  return database.transaction(async (transaction) => {
    const locked = await lockBriefForOrganization({
      organizationId,
      briefId,
      database: transaction,
    });
    if (!locked) throw new BriefNotFoundError();

    if (status === AssessmentBriefStatus.Active && locked.body.trim() === "") {
      throw new BriefNotActiveError("Write the brief before making it active");
    }

    // The version is untouched on purpose: a status change alters nothing a
    // candidate was asked to build.
    const [updated] = await transaction
      .update(assessmentBrief)
      .set({ status })
      .where(eq(assessmentBrief.id, briefId))
      .returning();
    if (!updated) throw new BriefNotFoundError();

    return toAssessmentBriefSummary(updated);
  });
}
