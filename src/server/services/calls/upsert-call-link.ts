import { and, eq } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import type { CallLinkKind } from "@/lib/enums/calls";
import { CallLinkNotFoundError, CallWriteError } from "@/lib/errors/calls";
import { toCallLinkKind } from "@/lib/helpers/calls/to-call-link-kind";
import type { CallLinkSummary } from "@/lib/types/calls";
import { db, type DbOrTransaction } from "@/server/db/client";
import { organizationCallLink } from "@/server/db/schema";
import { lockOrganizationForCallLinks } from "@/server/services/calls/helpers";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import { isUniqueViolation } from "@/server/services/organizations/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UpsertCallLinkInput = {
  organizationId: string;
  actorUserId: string;
  /** Null for a link the workspace has not saved yet. */
  callLinkId: string | null;
  label: string;
  url: string;
  kind: CallLinkKind;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Save a new meeting link, or rewrite one the workspace already has. */
export async function upsertCallLink({
  organizationId,
  actorUserId,
  callLinkId,
  label,
  url,
  kind,
  database = db,
}: UpsertCallLinkInput): Promise<CallLinkSummary> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  try {
    const row = await database.transaction(async (transaction) => {
      await lockOrganizationForCallLinks({ organizationId, database: transaction });

      if (callLinkId !== null) {
        const [existing] = await transaction
          .select({ url: organizationCallLink.url })
          .from(organizationCallLink)
          .where(
            and(
              eq(organizationCallLink.id, callLinkId),
              eq(organizationCallLink.organizationId, organizationId),
            ),
          )
          .limit(1);
        if (!existing) throw new CallLinkNotFoundError();

        const [updated] = await transaction
          .update(organizationCallLink)
          .set({
            label,
            url,
            kind,
            // A different URL is a different event type, which has proven
            // nothing about carrying the hidden booking question.
            bookingFieldVerifiedAt: existing.url === url ? undefined : null,
          })
          .where(
            and(
              eq(organizationCallLink.id, callLinkId),
              eq(organizationCallLink.organizationId, organizationId),
            ),
          )
          .returning();
        if (!updated) throw new CallLinkNotFoundError();
        return updated;
      }

      const [existingDefault] = await transaction
        .select({ id: organizationCallLink.id })
        .from(organizationCallLink)
        .where(
          and(
            eq(organizationCallLink.organizationId, organizationId),
            eq(organizationCallLink.isDefault, true),
          ),
        )
        .limit(1);

      // The first link a workspace saves is its default: making somebody save
      // a link and then promote it is two clicks for one intention.
      const [created] = await transaction
        .insert(organizationCallLink)
        .values({
          organizationId,
          label,
          url,
          kind,
          isDefault: existingDefault === undefined,
        })
        .returning();
      if (!created) throw new CallWriteError();
      return created;
    });

    return {
      id: row.id,
      label: row.label,
      url: row.url,
      kind: toCallLinkKind(row.kind),
      isDefault: row.isDefault,
      bookingFieldVerifiedAt: row.bookingFieldVerifiedAt,
      createdAt: row.createdAt,
    };
  } catch (error) {
    // Caught out here: a unique violation aborts the transaction, so nothing
    // inside it could have recovered from one.
    if (isUniqueViolation(error)) throw new CallWriteError();
    throw error;
  }
}
