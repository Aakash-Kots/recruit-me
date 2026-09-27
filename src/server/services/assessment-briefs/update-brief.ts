import { eq } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { BriefNotFoundError } from "@/lib/errors/assessments";
import type { AssessmentBriefDetail } from "@/lib/types/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentBrief } from "@/server/db/schema";
import {
  findBriefForOrganization,
  lockBriefForOrganization,
  toAssessmentBriefSummary,
} from "@/server/services/assessment-briefs/helpers";
import { validateTemplateRepository } from "@/server/services/assessment-briefs/validate-template-repository";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UpdateBriefServiceInput = {
  organizationId: string;
  actorUserId: string;
  briefId: string;
  title: string;
  body: string;
  stackTags: string[];
  templateRepositoryFullName: string | null;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Editing a brief that has already gone out to somebody bumps its version, so an
// assessment can tell it was issued against an earlier edit.
/** Save a brief's content, versioning it if it has been issued. */
export async function updateBrief({
  organizationId,
  actorUserId,
  briefId,
  title,
  body,
  stackTags,
  templateRepositoryFullName,
  database = db,
}: UpdateBriefServiceInput): Promise<AssessmentBriefDetail> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  const existing = await findBriefForOrganization({
    organizationId,
    briefId,
    database,
  });
  if (!existing) throw new BriefNotFoundError();

  // Checked out here rather than inside the transaction: a GitHub round trip
  // holding a row lock open is how a slow API becomes a stuck workspace.
  // GitHub's own casing is stored, so provisioning cannot 404 on a spelling.
  let nextTemplateRepositoryFullName = templateRepositoryFullName;
  if (
    templateRepositoryFullName !== null &&
    templateRepositoryFullName !== existing.templateRepositoryFullName
  ) {
    const checked = await validateTemplateRepository({
      organizationId,
      actorUserId,
      templateRepositoryFullName,
      database,
    });
    nextTemplateRepositoryFullName = checked.fullName;
  }

  return database.transaction(async (transaction) => {
    const locked = await lockBriefForOrganization({
      organizationId,
      briefId,
      database: transaction,
    });
    if (!locked) throw new BriefNotFoundError();

    // Autosave and publish both save whatever is on screen; an unchanged save
    // must not write, or an issued brief would gain a version for nothing.
    const isUnchanged =
      locked.title === title &&
      locked.body === body &&
      locked.templateRepositoryFullName === nextTemplateRepositoryFullName &&
      locked.stackTags.length === stackTags.length &&
      locked.stackTags.every((tag, index) => tag === stackTags[index]);
    if (isUnchanged) {
      return { brief: toAssessmentBriefSummary(locked), body: locked.body };
    }

    const nextVersion =
      locked.firstIssuedAt === null ? locked.version : locked.version + 1;

    const [updated] = await transaction
      .update(assessmentBrief)
      .set({
        title,
        body,
        stackTags,
        templateRepositoryFullName: nextTemplateRepositoryFullName,
        version: nextVersion,
      })
      .where(eq(assessmentBrief.id, briefId))
      .returning();
    if (!updated) throw new BriefNotFoundError();

    return { brief: toAssessmentBriefSummary(updated), body: updated.body };
  });
}
