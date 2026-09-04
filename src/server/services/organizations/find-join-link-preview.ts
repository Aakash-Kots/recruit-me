import { eq } from "drizzle-orm";
import { isJoinLinkUsable } from "@/lib/helpers/organizations/is-join-link-usable";
import { toOrganizationRole } from "@/lib/helpers/organizations/to-organization-role";
import type { JoinLinkPreview } from "@/lib/types/organizations";
import { db, type DbOrTransaction } from "@/server/db/client";
import { organization, organizationJoinLink } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindJoinLinkPreviewInput = {
  token: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A dead link and an unknown one both come back null: telling them apart would
// confirm to a stranger that a workspace with that link once existed.
/** What a join link would admit the viewer to, or null when it no longer can. */
export async function findJoinLinkPreview({
  token,
  database = db,
}: FindJoinLinkPreviewInput): Promise<JoinLinkPreview | null> {
  const [row] = await database
    .select({
      organizationId: organization.id,
      organizationName: organization.name,
      organizationSlug: organization.slug,
      role: organizationJoinLink.role,
      revokedAt: organizationJoinLink.revokedAt,
      expiresAt: organizationJoinLink.expiresAt,
    })
    .from(organizationJoinLink)
    .innerJoin(organization, eq(organization.id, organizationJoinLink.organizationId))
    .where(eq(organizationJoinLink.token, token))
    .limit(1);
  if (!row || !isJoinLinkUsable({ ...row, now: new Date() })) return null;

  return {
    organizationId: row.organizationId,
    organizationName: row.organizationName,
    organizationSlug: row.organizationSlug,
    role: toOrganizationRole(row.role),
  };
}
