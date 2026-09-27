import { and, eq, inArray } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import {
  BriefNotActiveError,
  BriefNotFoundError,
} from "@/lib/errors/assessments";
import { RoleNotFoundError } from "@/lib/errors/roles";
import { diffRoleBriefs } from "@/lib/helpers/roles/diff-role-briefs";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentBrief, role, roleBrief } from "@/server/db/schema";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import { readRoleBriefs } from "@/server/services/roles/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SetRoleBriefsInput = {
  organizationId: string;
  actorUserId: string;
  roleId: string;
  /** Every brief the role should give out, in order. */
  briefIds: string[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The whole list is saved at once, so adding, removing and reordering are one
// write. A newly added brief may be a draft but not archived: one archived
// after it was attached stays until a manager removes it. Removing deletes the row only,
// and assessments already issued from that brief keep it.
/** Replace the briefs a role gives out with the given list, in order. */
export async function setRoleBriefs({
  organizationId,
  actorUserId,
  roleId,
  briefIds,
  database = db,
}: SetRoleBriefsInput): Promise<AssessmentBriefSummary[]> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  return database.transaction(async (transaction) => {
    // Locked so two managers saving at once queue rather than both inserting
    // the same brief into the unique (role, brief) index.
    const [roleRow] = await transaction
      .select({ id: role.id })
      .from(role)
      .where(and(eq(role.id, roleId), eq(role.organizationId, organizationId)))
      .limit(1)
      .for("update");
    if (!roleRow) throw new RoleNotFoundError();

    const briefRows =
      briefIds.length === 0
        ? []
        : await transaction
            .select({ id: assessmentBrief.id, status: assessmentBrief.status })
            .from(assessmentBrief)
            .where(
              and(
                eq(assessmentBrief.organizationId, organizationId),
                inArray(assessmentBrief.id, briefIds),
              ),
            );
    const statusByBriefId = new Map(briefRows.map((row) => [row.id, row.status]));
    if (briefIds.some((briefId) => !statusByBriefId.has(briefId))) {
      throw new BriefNotFoundError();
    }

    const current = await transaction
      .select({
        id: roleBrief.id,
        briefId: roleBrief.briefId,
        position: roleBrief.position,
      })
      .from(roleBrief)
      .where(eq(roleBrief.roleId, roleId));
    const diff = diffRoleBriefs({ current, nextBriefIds: briefIds });

    if (
      diff.inserts.some(
        (entry) => statusByBriefId.get(entry.briefId) === AssessmentBriefStatus.Archived,
      )
    ) {
      throw new BriefNotActiveError("An archived brief can't be added to a role");
    }

    if (diff.deletes.length > 0) {
      await transaction.delete(roleBrief).where(inArray(roleBrief.id, diff.deletes));
    }
    for (const entry of diff.updates) {
      await transaction
        .update(roleBrief)
        .set({ position: entry.position })
        .where(eq(roleBrief.id, entry.id));
    }
    if (diff.inserts.length > 0) {
      await transaction.insert(roleBrief).values(
        diff.inserts.map((entry) => ({
          organizationId,
          roleId,
          briefId: entry.briefId,
          position: entry.position,
          createdByUserId: actorUserId,
        })),
      );
    }

    const saved = await readRoleBriefs({
      organizationId,
      roleIds: [roleId],
      database: transaction,
    });
    return saved.map((row) => row.brief);
  });
}
