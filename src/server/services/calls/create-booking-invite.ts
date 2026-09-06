import { and, eq } from "drizzle-orm";
import { BOOKING_INVITE_TTL_DAYS } from "@/lib/constants/integrations";
import type { CallKind } from "@/lib/enums/calls";
import { IntegrationProvider } from "@/lib/enums/integrations";
import {
  CallLinkNotFoundError,
  CallLinkNotVerifiedError,
  CallWriteError,
} from "@/lib/errors/calls";
import { IntegrationNotFoundError } from "@/lib/errors/integrations";
import { LeadNotFoundError } from "@/lib/errors/leads";
import { toBookingInviteStatus } from "@/lib/helpers/cal/to-booking-invite-status";
import { buildBookingUrl } from "@/lib/helpers/calls/build-booking-url";
import { mintBookingToken } from "@/lib/helpers/calls/mint-booking-token";
import { toCallKind } from "@/lib/helpers/calls/to-call-kind";
import type { BookingInviteSummary } from "@/lib/types/integrations";
import { db, type DbOrTransaction } from "@/server/db/client";
import { callBookingInvite, organizationCallLink } from "@/server/db/schema";
import { findLeadForOrganization } from "@/server/services/leads/helpers";
import { findOrganizationIntegration } from "@/server/services/integrations/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateBookingInviteInput = {
  organizationId: string;
  actorUserId: string;
  leadId: string;
  callLinkId: string;
  kind: CallKind;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Gated on membership rather than the manager role, for the same reason saved
// links are: every member schedules calls, and sending one is that same act.
/** Mint a booking link that attributes whatever the candidate books to a lead. */
export async function createBookingInvite({
  organizationId,
  actorUserId,
  leadId,
  callLinkId,
  kind,
  database = db,
}: CreateBookingInviteInput): Promise<BookingInviteSummary> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const integration = await findOrganizationIntegration({
    organizationId,
    provider: IntegrationProvider.CalCom,
    database,
  });
  if (!integration) throw new IntegrationNotFoundError();

  return database.transaction(async (transaction) => {
    const lead = await findLeadForOrganization({
      organizationId,
      leadId,
      database: transaction,
    });
    if (!lead) throw new LeadNotFoundError();

    const [link] = await transaction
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
    if (link.bookingFieldVerifiedAt === null) {
      throw new CallLinkNotVerifiedError();
    }

    // Minted here rather than defaulted by the column, because the booking URL
    // is built from the token and both have to exist before the row is written.
    const token = mintBookingToken();
    const expiresAt = new Date(
      Date.now() + BOOKING_INVITE_TTL_DAYS * 24 * 60 * 60 * 1000,
    );

    const [created] = await transaction
      .insert(callBookingInvite)
      .values({
        organizationId,
        leadId,
        token,
        callLinkId: link.id,
        kind,
        bookingUrl: buildBookingUrl({ callLinkUrl: link.url, token }),
        expiresAt,
        createdByUserId: actorUserId,
      })
      .returning();
    if (!created) throw new CallWriteError();

    return {
      bookingInviteId: created.id,
      status: toBookingInviteStatus({
        revokedAt: created.revokedAt,
        expiresAt: created.expiresAt,
        bookingCount: created.bookingCount,
        now: new Date(),
      }),
      kind: toCallKind(created.kind),
      bookingUrl: created.bookingUrl,
      bookingCount: created.bookingCount,
      expiresAt: created.expiresAt,
      createdAt: created.createdAt,
    };
  });
}
