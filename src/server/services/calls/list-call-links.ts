import { asc, desc, eq } from "drizzle-orm";
import { toCallLinkKind } from "@/lib/helpers/calls/to-call-link-kind";
import type { CallLinkSummary } from "@/lib/types/calls";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { organizationCallLink } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListCallLinksInput = {
  organizationId: string;
  actorUserId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Gated on membership rather than on the manager role that edits these: every
// member schedules calls, and a link they cannot read is a link they cannot use.
/** The workspace's saved meeting links, the default one first. */
export async function listCallLinks({
  organizationId,
  actorUserId,
  database = dbRead,
}: ListCallLinksInput): Promise<CallLinkSummary[]> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const rows = await database
    .select({
      id: organizationCallLink.id,
      label: organizationCallLink.label,
      url: organizationCallLink.url,
      kind: organizationCallLink.kind,
      isDefault: organizationCallLink.isDefault,
      bookingFieldVerifiedAt: organizationCallLink.bookingFieldVerifiedAt,
      createdAt: organizationCallLink.createdAt,
    })
    .from(organizationCallLink)
    .where(eq(organizationCallLink.organizationId, organizationId))
    .orderBy(desc(organizationCallLink.isDefault), asc(organizationCallLink.label));

  return rows.map((row) => ({ ...row, kind: toCallLinkKind(row.kind) }));
}
