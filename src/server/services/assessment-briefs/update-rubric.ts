import { eq, inArray } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import {
  BriefNotFoundError,
  RubricCriterionNotFoundError,
  RubricInvalidError,
} from "@/lib/errors/assessments";
import type { RubricCriterionEdit } from "@/lib/schemas";
import type { RubricCriterionView } from "@/lib/types/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentBrief, assessmentRubricCriterion } from "@/server/db/schema";
import {
  listCriteriaAtVersion,
  lockBriefForOrganization,
  repositionRubricCriteria,
} from "@/server/services/assessment-briefs/helpers";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UpdateRubricServiceInput = {
  organizationId: string;
  actorUserId: string;
  briefId: string;
  criteria: RubricCriterionEdit[];
  database?: DbOrTransaction;
};

type PositionedCriterion = RubricCriterionEdit & { position: number };

type InsertRubricCriteriaInput = {
  briefId: string;
  briefVersion: number;
  positioned: PositionedCriterion[];
  transaction: DbOrTransaction;
};

type RewriteRubricInPlaceInput = InsertRubricCriteriaInput & {
  existing: RubricCriterionView[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Any submitted id is dropped rather than reused: ids are minted by the column
// default so a row a score points at is never rewritten under it.
/** Insert criteria rows at one version of one brief. */
async function insertRubricCriteria({
  briefId,
  briefVersion,
  positioned,
  transaction,
}: InsertRubricCriteriaInput): Promise<void> {
  await transaction.insert(assessmentRubricCriterion).values(
    positioned.map((criterion) => ({
      briefId,
      briefVersion,
      title: criterion.title,
      description: criterion.description,
      weight: criterion.weight,
      position: criterion.position,
    })),
  );
}

/** Apply adds, renames, reorders and deletes to the current generation. */
async function rewriteRubricInPlace({
  briefId,
  briefVersion,
  positioned,
  existing,
  transaction,
}: RewriteRubricInPlaceInput): Promise<void> {
  const existingIds = new Set(existing.map((criterion) => criterion.id));
  const keptIds = new Set(
    positioned.flatMap((criterion) =>
      criterion.id === null ? [] : [criterion.id],
    ),
  );
  for (const keptId of keptIds) {
    if (!existingIds.has(keptId)) throw new RubricCriterionNotFoundError();
  }

  const deletedIds = existing
    .map((criterion) => criterion.id)
    .filter((criterionId) => !keptIds.has(criterionId));
  if (deletedIds.length > 0) {
    await transaction
      .delete(assessmentRubricCriterion)
      .where(inArray(assessmentRubricCriterion.id, deletedIds));
  }

  // Two phases because (briefId, briefVersion, position) is unique: parking the
  // kept rows on negative positions first means a reorder never collides midway.
  for (const criterion of positioned) {
    if (criterion.id === null) continue;
    await transaction
      .update(assessmentRubricCriterion)
      .set({ position: -criterion.position })
      .where(eq(assessmentRubricCriterion.id, criterion.id));
  }
  for (const criterion of positioned) {
    if (criterion.id === null) continue;
    await transaction
      .update(assessmentRubricCriterion)
      .set({
        title: criterion.title,
        description: criterion.description,
        weight: criterion.weight,
        position: criterion.position,
      })
      .where(eq(assessmentRubricCriterion.id, criterion.id));
  }

  const added = positioned.filter((criterion) => criterion.id === null);
  if (added.length > 0) {
    await insertRubricCriteria({
      briefId,
      briefVersion,
      positioned: added,
      transaction,
    });
  }
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Rewrite a brief's whole rubric: adds, renames, reorders and deletes. */
export async function updateRubric({
  organizationId,
  actorUserId,
  briefId,
  criteria,
  database = db,
}: UpdateRubricServiceInput): Promise<RubricCriterionView[]> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  // Re-checked here rather than left to the caller's schema: a service is
  // reachable from the Hono server and the workers too.
  if (criteria.length === 0) throw new RubricInvalidError();
  if (criteria.some((criterion) => criterion.weight <= 0)) {
    throw new RubricInvalidError("Weights must be above zero");
  }

  return database.transaction(async (transaction) => {
    const locked = await lockBriefForOrganization({
      organizationId,
      briefId,
      database: transaction,
    });
    if (!locked) throw new BriefNotFoundError();

    const positioned = repositionRubricCriteria(criteria);

    if (locked.firstIssuedAt === null) {
      const existing = await listCriteriaAtVersion({
        briefId,
        briefVersion: locked.version,
        database: transaction,
      });
      await rewriteRubricInPlace({
        briefId,
        briefVersion: locked.version,
        positioned,
        existing,
        transaction,
      });

      return listCriteriaAtVersion({
        briefId,
        briefVersion: locked.version,
        database: transaction,
      });
    }

    // Nothing exists at the new version yet, so this path needs no parking
    // phase — the whole rubric is inserted at positions nothing else holds.
    const nextVersion = locked.version + 1;
    await insertRubricCriteria({
      briefId,
      briefVersion: nextVersion,
      positioned,
      transaction,
    });
    await transaction
      .update(assessmentBrief)
      .set({ version: nextVersion })
      .where(eq(assessmentBrief.id, briefId));

    return listCriteriaAtVersion({
      briefId,
      briefVersion: nextVersion,
      database: transaction,
    });
  });
}
