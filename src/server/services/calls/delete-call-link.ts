import { and, eq } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { CallLinkNotFoundError } from "@/lib/errors/calls";
import { db, type DbOrTransaction } from "@/server/db/client";
import { organizationCallLink } from "@/server/db/schema";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DeleteCallLinkInput = {
  organizationId: string;
  actorUserId: string;
  callLinkId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Calls are untouched: each one copied its URL at creation and holds no
// reference back here, so deleting a link cannot rewrite anybody's history.
// Nothing is promoted in its place either — a workspace with no default asks
// the next scheduler to pick, rather than silently choosing for them.
/** Forget one of the workspace's saved meeting links. */
export async function deleteCallLink({
  organizationId,
  actorUserId,
  callLinkId,
  database = db,
}: DeleteCallLinkInput): Promise<void> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  const [deleted] = await database
    .delete(organizationCallLink)
    .where(
      and(
        eq(organizationCallLink.id, callLinkId),
        eq(organizationCallLink.organizationId, organizationId),
      ),
    )
    .returning({ id: organizationCallLink.id });
  if (!deleted) throw new CallLinkNotFoundError();
}
