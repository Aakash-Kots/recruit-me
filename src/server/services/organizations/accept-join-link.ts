import { eq, sql } from "drizzle-orm";
import { OrganizationJoinLinkInvalidError } from "@/lib/errors/organizations";
import { isJoinLinkUsable } from "@/lib/helpers/organizations/is-join-link-usable";
import type { WorkspaceSummary } from "@/lib/types/organizations";
import { UserPrimaryIntent } from "@/lib/enums/onboarding";
import { db, type DbOrTransaction } from "@/server/db/client";
import { member, organization, organizationJoinLink } from "@/server/db/schema";
import { setPrimaryIntentIfUnset } from "@/server/services/onboarding/set-primary-intent-if-unset";
import { findOrganizationMember } from "@/server/services/organizations/find-organization-member";
import { toWorkspaceSummary } from "@/server/services/organizations/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AcceptJoinLinkInput = {
  token: string;
  userId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Joining a workspace is as clear a hiring signal as the picker, so a fresh
// account that arrived through a link never sees it.
/** Admit the user through a join link, or return the membership they have. */
export async function acceptJoinLink({
  token,
  userId,
  database = db,
}: AcceptJoinLinkInput): Promise<WorkspaceSummary> {
  return database.transaction(async (transaction) => {
    // Locked so a revoke racing an accept cannot admit someone through a link
    // that was already dead when their request was read.
    const [link] = await transaction
      .select()
      .from(organizationJoinLink)
      .where(eq(organizationJoinLink.token, token))
      .limit(1)
      .for("update");
    if (!link || !isJoinLinkUsable({ ...link, now: new Date() })) {
      throw new OrganizationJoinLinkInvalidError();
    }

    const [workspace] = await transaction
      .select()
      .from(organization)
      .where(eq(organization.id, link.organizationId))
      .limit(1);
    if (!workspace) throw new OrganizationJoinLinkInvalidError();

    await setPrimaryIntentIfUnset({
      userId,
      intent: UserPrimaryIntent.Hiring,
      database: transaction,
    });

    // Re-following a link keeps the role already held; it never demotes.
    const existing = await findOrganizationMember({
      organizationId: link.organizationId,
      userId,
      database: transaction,
    });
    if (existing) {
      return toWorkspaceSummary({ organization: workspace, role: existing.role });
    }

    await transaction.insert(member).values({
      organizationId: link.organizationId,
      userId,
      role: link.role,
    });
    await transaction
      .update(organizationJoinLink)
      .set({ useCount: sql`${organizationJoinLink.useCount} + 1` })
      .where(eq(organizationJoinLink.id, link.id));

    return toWorkspaceSummary({ organization: workspace, role: link.role });
  });
}
