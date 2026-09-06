import { and, eq, sql } from "drizzle-orm";
import { CalWebhookEvent } from "@/lib/enums/cal";
import { CalUnmatchedReason, CallStatus } from "@/lib/enums/calls";
import { IntegrationProvider } from "@/lib/enums/integrations";
import { extractBookingRef } from "@/lib/helpers/cal/extract-booking-ref";
import { resolveBookingMeetingUrl } from "@/lib/helpers/cal/resolve-booking-meeting-url";
import { toBookingWindow } from "@/lib/helpers/cal/to-booking-window";
import { toCallKind } from "@/lib/helpers/calls/to-call-kind";
import { toCalWebhookEvent } from "@/lib/helpers/cal/to-cal-webhook-event";
import type { IngestBookingResult } from "@/lib/types/integrations";
import type { WebhookDeliveryPayload } from "@/lib/types/webhooks";
import type { CalBookingPayload } from "@/lib/schemas";
import { db, type DbOrTransaction } from "@/server/db/client";
import { call, calUnmatchedBooking, callBookingInvite, organizationCallLink } from "@/server/db/schema";
import type { CallBookingInvite } from "@/server/db/types";
import {
  findBookingInviteByToken,
  findCallByExternalBookingUid,
  findCallLinkByVerificationToken,
  insertBookingCall,
} from "@/server/services/calls/helpers";
import { markIntegrationActive } from "@/server/services/integrations/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IngestBookingInput = {
  organizationId: string;
  /** Cal.com's raw trigger name, kept as text so an unknown one is still logged. */
  triggerEvent: string;
  booking: CalBookingPayload;
  /** The whole delivery body, kept on an unmatched row so it can be replayed. */
  payload: WebhookDeliveryPayload;
  webhookDeliveryId: string | null;
  /** When the provider says this happened; the ordering guard compares to it. */
  occurredAt: Date;
  database?: DbOrTransaction;
};

type RecordUnmatchedInput = {
  organizationId: string;
  booking: CalBookingPayload;
  payload: WebhookDeliveryPayload;
  webhookDeliveryId: string | null;
  triggerEvent: string;
  unmatchedReason: CalUnmatchedReason;
  startsAt: Date;
  durationMinutes: number;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A booking and a reschedule are the only triggers worth surfacing when they
// cannot be attributed: a cancel nobody can place is noise, not a queue item.
const UNMATCHABLE_EVENTS: readonly CalWebhookEvent[] = [
  CalWebhookEvent.BookingCreated,
  CalWebhookEvent.BookingRescheduled,
];

const IGNORED_RESULT: IngestBookingResult = {
  callId: null,
  unmatchedBookingId: null,
  applied: false,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Whoever Cal.com listed first, used to suggest a lead and never to pick one. */
function readPrimaryAttendee(booking: CalBookingPayload): {
  name: string | null;
  email: string | null;
} {
  const attendee = booking.attendees?.[0];

  return {
    name: attendee?.name ?? null,
    email: attendee?.email ?? null,
  };
}

// Deduplicated on the trigger as well as the booking, so a redelivered create
// reuses its row while a later reschedule of the same booking gets its own.
/** Record a verified booking nothing could attribute, or reuse its existing row. */
async function recordUnmatchedBooking({
  organizationId,
  booking,
  payload,
  webhookDeliveryId,
  triggerEvent,
  unmatchedReason,
  startsAt,
  durationMinutes,
  database,
}: RecordUnmatchedInput): Promise<string> {
  const [existing] = await database
    .select({ id: calUnmatchedBooking.id })
    .from(calUnmatchedBooking)
    .where(
      and(
        eq(calUnmatchedBooking.organizationId, organizationId),
        eq(calUnmatchedBooking.externalBookingUid, booking.uid),
        eq(calUnmatchedBooking.triggerEvent, triggerEvent),
      ),
    )
    .limit(1);
  if (existing) return existing.id;

  const attendee = readPrimaryAttendee(booking);
  const [created] = await database
    .insert(calUnmatchedBooking)
    .values({
      organizationId,
      webhookDeliveryId,
      externalBookingUid: booking.uid,
      triggerEvent,
      unmatchedReason,
      attendeeName: attendee.name,
      attendeeEmail: attendee.email,
      startsAt,
      durationMinutes,
      meetingUrl: booking.videoCallData?.url ?? booking.location ?? null,
      payload,
    })
    .returning({ id: calUnmatchedBooking.id });
  // The insert has no conflict target to swallow, so a missing row here is a
  // real write failure rather than a race, and the delivery should be retried.
  if (!created) throw new Error("Unmatched booking was not recorded");

  return created.id;
}

// Expiry deliberately does not appear here: Cal.com does not know about our
// TTL, so a candidate who books late is attributed rather than lost. Revocation
// is a deliberate act and is the only thing that stops a token resolving.
/** Why a booking could not be placed on a lead. */
function toUnmatchedReason(
  token: string | null,
  invite: CallBookingInvite | null,
): CalUnmatchedReason {
  if (token === null) return CalUnmatchedReason.RefMissing;

  return invite === null
    ? CalUnmatchedReason.RefUnknown
    : CalUnmatchedReason.InviteRevoked;
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The single path a provider booking takes into this platform, shared by the
// webhook and by reconcile, so the two can never disagree about what a booking
// means. It never moves a stage and never completes a call: both are human acts.
/** Apply one Cal.com booking to the workspace it belongs to. */
export async function ingestBooking({
  organizationId,
  triggerEvent,
  booking,
  payload,
  webhookDeliveryId,
  occurredAt,
  database = db,
}: IngestBookingInput): Promise<IngestBookingResult> {
  const event = toCalWebhookEvent(triggerEvent);
  // A requested booking is not yet a call, and an unrecognised trigger is one
  // this build has no opinion about. Both are logged and left alone.
  if (event === null || event === CalWebhookEvent.BookingRequested) {
    return IGNORED_RESULT;
  }

  const window = toBookingWindow(booking);
  if (window === null) return IGNORED_RESULT;

  const token = extractBookingRef(booking);

  return database.transaction(async (transaction) => {
    // A verification booking proves a link carries the hidden question. It
    // produces no call and no unmatched row — it only unlocks sending.
    if (token !== null) {
      const verifyingLink = await findCallLinkByVerificationToken({
        organizationId,
        token,
        database: transaction,
      });
      if (verifyingLink) {
        await transaction
          .update(organizationCallLink)
          .set({ bookingFieldVerifiedAt: occurredAt })
          .where(eq(organizationCallLink.id, verifyingLink.id));
        await markIntegrationActive({
          organizationId,
          provider: IntegrationProvider.CalCom,
          database: transaction,
        });

        return { callId: null, unmatchedBookingId: null, applied: true };
      }
    }

    const invite =
      token === null
        ? null
        : await findBookingInviteByToken({
            organizationId,
            token,
            database: transaction,
          });

    const existing = await findCallByExternalBookingUid({
      organizationId,
      externalBookingUid: booking.uid,
      database: transaction,
    });

    // What the row already knows beats what arrived late, so a create that
    // overtakes its own cancellation cannot resurrect the call.
    if (existing?.lastSyncedAt && existing.lastSyncedAt > occurredAt) {
      return { callId: existing.id, unmatchedBookingId: null, applied: false };
    }

    if (event === CalWebhookEvent.MeetingEnded) {
      // Nothing to hang the fact on. Reconcile backfills the booking itself;
      // inventing a call that already finished would be worse than waiting.
      if (!existing) return IGNORED_RESULT;

      await transaction
        .update(call)
        .set({ meetingEndedAt: occurredAt, lastSyncedAt: occurredAt })
        .where(eq(call.id, existing.id));

      return { callId: existing.id, unmatchedBookingId: null, applied: true };
    }

    const isCancellation =
      event === CalWebhookEvent.BookingCancelled ||
      event === CalWebhookEvent.BookingRejected;

    if (isCancellation) {
      if (existing) {
        // Only a live call is cancelled: a row already moved to Rescheduled is
        // the old half of a move, and Cal.com cancels it as part of moving it.
        if (existing.status !== CallStatus.Scheduled) {
          return { callId: existing.id, unmatchedBookingId: null, applied: false };
        }

        await transaction
          .update(call)
          .set({
            status: CallStatus.Cancelled,
            cancelledAt: occurredAt,
            lastSyncedAt: occurredAt,
          })
          .where(eq(call.id, existing.id));

        return { callId: existing.id, unmatchedBookingId: null, applied: true };
      }

      // No row yet, so the cancel overtook its own create. Written as a
      // cancelled call rather than dropped, so the ordering guard has something
      // to compare the create against when it lands.
      if (!invite || invite.revokedAt !== null) return IGNORED_RESULT;

      const tombstoneId = await insertBookingCall({
        organizationId,
        leadId: invite.leadId,
        kind: toCallKind(invite.kind),
        status: CallStatus.Cancelled,
        scheduledAt: window.startsAt,
        durationMinutes: window.durationMinutes,
        meetingUrl: resolveBookingMeetingUrl({
          booking,
          fallbackUrl: invite.bookingUrl,
        }),
        bookingInviteId: invite.id,
        externalBookingUid: booking.uid,
        bookedAt: occurredAt,
        cancelledAt: occurredAt,
        rescheduledFromCallId: null,
        lastSyncedAt: occurredAt,
        hostUserId: invite.createdByUserId,
        database: transaction,
      });

      return { callId: tombstoneId, unmatchedBookingId: null, applied: true };
    }

    if (invite === null || invite.revokedAt !== null) {
      if (!UNMATCHABLE_EVENTS.includes(event)) return IGNORED_RESULT;

      const unmatchedBookingId = await recordUnmatchedBooking({
        organizationId,
        booking,
        payload,
        webhookDeliveryId,
        triggerEvent,
        unmatchedReason: toUnmatchedReason(token, invite),
        startsAt: window.startsAt,
        durationMinutes: window.durationMinutes,
        database: transaction,
      });

      return { callId: null, unmatchedBookingId, applied: true };
    }

    // A redelivered create is the same booking at the same time; the row is
    // already right and its meeting URL is never rewritten, so only the
    // watermark moves.
    if (existing) {
      await transaction
        .update(call)
        .set({ lastSyncedAt: occurredAt })
        .where(eq(call.id, existing.id));

      return { callId: existing.id, unmatchedBookingId: null, applied: false };
    }

    // The move, not a rewrite: 03's invariant is that a call's meeting URL is
    // never changed under the candidate, so the old row is closed and a new one
    // points back at it.
    const rescheduledFrom =
      event === CalWebhookEvent.BookingRescheduled && booking.rescheduleUid
        ? await findCallByExternalBookingUid({
            organizationId,
            externalBookingUid: booking.rescheduleUid,
            database: transaction,
          })
        : null;

    if (rescheduledFrom && rescheduledFrom.status === CallStatus.Scheduled) {
      await transaction
        .update(call)
        .set({ status: CallStatus.Rescheduled, lastSyncedAt: occurredAt })
        .where(eq(call.id, rescheduledFrom.id));
    }

    const callId = await insertBookingCall({
      organizationId,
      leadId: invite.leadId,
      kind: toCallKind(invite.kind),
      status: CallStatus.Scheduled,
      scheduledAt: window.startsAt,
      durationMinutes: window.durationMinutes,
      meetingUrl: resolveBookingMeetingUrl({
        booking,
        fallbackUrl: invite.bookingUrl,
      }),
      bookingInviteId: invite.id,
      externalBookingUid: booking.uid,
      bookedAt: occurredAt,
      cancelledAt: null,
      rescheduledFromCallId: rescheduledFrom?.id ?? null,
      lastSyncedAt: occurredAt,
      hostUserId: invite.createdByUserId,
      database: transaction,
    });

    // A move spends nothing: the candidate booked once and then changed when,
    // which is the normal case rather than a second use of the link.
    if (event === CalWebhookEvent.BookingCreated) {
      await transaction
        .update(callBookingInvite)
        .set({ bookingCount: sql`${callBookingInvite.bookingCount} + 1` })
        .where(eq(callBookingInvite.id, invite.id));
    }

    return { callId, unmatchedBookingId: null, applied: true };
  });
}
