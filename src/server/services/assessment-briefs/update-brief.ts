import { eq } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import {
  type AssessmentEnvironment,
  AssessmentFormat,
} from "@/lib/enums/assessments";
import { BriefNotFoundError } from "@/lib/errors/assessments";
import type { AssessmentBriefDetail } from "@/lib/types/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentBrief } from "@/server/db/schema";
import {
  copyCriteriaForward,
  findBriefForOrganization,
  listCriteriaAtVersion,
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
  expectedHours: number;
  deadlineDays: number;
  stackTags: string[];
  templateRepositoryFullName: string | null;
  environment: AssessmentEnvironment;
  format: AssessmentFormat;
  timeLimitMinutes: number | null;
  startWindowHours: number | null;
  database?: DbOrTransaction;
};

type StoredTimeBudgetInput = {
  format: AssessmentFormat;
  expectedHours: number;
  timeLimitMinutes: number | null;
  startWindowHours: number | null;
};

type StoredTimeBudget = {
  expectedHours: number;
  timeLimitMinutes: number | null;
  startWindowHours: number | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MINUTES_PER_HOUR = 60;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Written here rather than trusted from the client, so the stored row is
// consistent whatever was left in the hidden inputs. A timed brief keeps a
// whole-hour `expectedHours` so lists and the copilot still read a number.
function resolveStoredTimeBudget({
  format,
  expectedHours,
  timeLimitMinutes,
  startWindowHours,
}: StoredTimeBudgetInput): StoredTimeBudget {
  if (format !== AssessmentFormat.Timed) {
    return { expectedHours, timeLimitMinutes: null, startWindowHours: null };
  }
  return {
    expectedHours:
      timeLimitMinutes === null
        ? expectedHours
        : Math.ceil(timeLimitMinutes / MINUTES_PER_HOUR),
    timeLimitMinutes,
    startWindowHours,
  };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Editing a brief that has already gone out to somebody moves it to a new
// version rather than rewriting the old one, so the rubric an assessment was
// scored against keeps saying what it said.
/** Save a brief's prose and expectations, versioning it if it has been issued. */
export async function updateBrief({
  organizationId,
  actorUserId,
  briefId,
  title,
  body,
  expectedHours,
  deadlineDays,
  stackTags,
  templateRepositoryFullName,
  environment,
  format,
  timeLimitMinutes,
  startWindowHours,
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

    const nextVersion =
      locked.firstIssuedAt === null ? locked.version : locked.version + 1;
    if (nextVersion !== locked.version) {
      await copyCriteriaForward({
        briefId,
        fromVersion: locked.version,
        toVersion: nextVersion,
        transaction,
      });
    }

    const [updated] = await transaction
      .update(assessmentBrief)
      .set({
        title,
        body,
        ...resolveStoredTimeBudget({
          format,
          expectedHours,
          timeLimitMinutes,
          startWindowHours,
        }),
        deadlineDays,
        stackTags,
        templateRepositoryFullName: nextTemplateRepositoryFullName,
        environment,
        format,
        version: nextVersion,
      })
      .where(eq(assessmentBrief.id, briefId))
      .returning();
    if (!updated) throw new BriefNotFoundError();

    const criteria = await listCriteriaAtVersion({
      briefId,
      briefVersion: nextVersion,
      database: transaction,
    });

    return {
      brief: toAssessmentBriefSummary({
        row: updated,
        criterionCount: criteria.length,
      }),
      body: updated.body,
      criteria,
    };
  });
}
