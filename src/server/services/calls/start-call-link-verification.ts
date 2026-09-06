import { and, eq } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { IntegrationProvider } from "@/lib/enums/integrations";
import { CallLinkNotFoundError } from "@/lib/errors/calls";
import { IntegrationNotFoundError } from "@/lib/errors/integrations";
import { buildBookingUrl } from "@/lib/helpers/calls/build-booking-url";
import { mintBookingToken } from "@/lib/helpers/calls/mint-booking-token";
import type { CallLinkVerification } from "@/lib/types/integrations";
import { db, type DbOrTransaction } from "@/server/db/client";
import { organizationCallLink } from "@/server/db/schema";
import { findOrganizationIntegration } from "@/server/services/integrations/helpers";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StartCallLinkVerificationInput = {
  organizationId: string;
  actorUserId: string;
  callLinkId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The gate the whole attribution design rests on. Under the pessimistic carrier
// a link whose event type is missing the hidden booking question loses every
// booking silently, so a link is not sendable until one has come back through it.
/** Hand back the URL that proves a saved link carries the booking question. */
export async function startCallLinkVerification({
  organizationId,
  actorUserId,
  callLinkId,
  database = db,
}: StartCallLinkVerificationInput): Promise<CallLinkVerification> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  const integration = await findOrganizationIntegration({
    organizationId,
    provider: IntegrationProvider.CalCom,
    database,
  });
  if (!integration) throw new IntegrationNotFoundError();

  const [link] = await database
    .select()
    .from(organizationCallLink)
    .where(
      and(
        eq(organizationCallLink.id, callLinkId),
        eq(organizationCallLink.organizationId, organizationId),
      ),
    )
    .limit(1);
  if (!link) throw new CallLinkNotFoundError();

  // Reused rather than reminted, so opening the panel twice does not invalidate
  // a verification booking somebody is part-way through making.
  const token = link.bookingFieldVerificationToken ?? mintBookingToken();
  if (link.bookingFieldVerificationToken === null) {
    await database
      .update(organizationCallLink)
      .set({ bookingFieldVerificationToken: token })
      .where(eq(organizationCallLink.id, link.id));
  }

  return {
    callLinkId: link.id,
    verificationUrl: buildBookingUrl({ callLinkUrl: link.url, token }),
    verifiedAt: link.bookingFieldVerifiedAt,
  };
}
